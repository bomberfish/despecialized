# Turbo Studio Protocol Notes

Reverse-engineered from `sbc-updater-tool.exe` (Turbo Studio v2.8.312, April 2022).
Qt/QML desktop app using `hidapi.dll` for USB HID communication.

## Update Mechanism

### Auth
- OAuth2 via `sbc-gateway-prod.specialized.com/auth-service/uaa/oauth/token`
- Legacy login: `https://api-sp.zone5cloud.com/rest/auth/login` / `/rest/auth/refresh`
- Headers: `Api-Key`, `Api-Key-Secret`, `Authorization: Bearer <token>`, `X-SBC-App-Type`, `X-SBC-App-Version`

### Endpoints (all on `sbc-gateway-prod.specialized.com`)
| Endpoint | Purpose |
|---|---|
| `/mc-app-settings-service/app_settings/by_setting_type/ts_config` | Turbo Studio configuration |
| `/mc-component-service/component_systems` | List component systems |
| `/mc-component-service/firmware_bundles/by_component_system` | Firmware bundle lookup by system |
| `/mc-component-service/firmware_bundles/by_components` | Firmware bundle lookup by components |
| `/mc-component-service/v1/factory_component_list` | Factory component list |
| `/mc-component-service/v3/motor_variants` | Motor variants |
| `/mc-component-service/bike_models/by_agile_id` | Bike model info |
| `/file-service/v2/files/url` | Signed download URLs (`DOWNLOAD_FILE_LINK_SIGNED_URL`) |
| `/file-service/logs/factorystudio` | Log upload |
| `/keystore-service/v1/keystores` | Encryption keys (v1; bike uses v2) |
| `/mc-bike-settings-service/v3/bike_settings/records/production` | Production records |
| `/mc-bike-settings-service/v3/bike_settings/batteries` | Battery settings |
| `/mc-bike-settings-service/v3/bike_settings/battery-diagnostics` | Battery diagnostics |
| `/service-action-service/v2/service_activities` | Service activities |

### App Self-Update Flow
1. `ApplicationUpdateManager::checkForUpdates` checks for new version
2. `ApplicationUpdateManager::requestBundle` fetches update info
3. Firmware files downloaded via `DOWNLOAD_FILE_LINK_SIGNED_URL` signed URLs
4. `launchUpdateInstaller` runs the downloaded `.exe`
5. Config flags: `app/forceApplicationUpdates`, `app/ignoreApplicationUpdates`, `app/useBetaVersion`

### Other Config Keys
- `app/bundleType` — firmware bundle type selector
- `app/endpointSetIndex` — switches between dev/staging/prod (dev: `sbc-gateway-dev`, staging: `sbc-gateway-staging`)
- `app/stationType` — station type identifier
- `app/minSMPVersionMajor/Minor`, `app/maxSMPVersionMajor/Minor` — SMP version bounds
- `app/minBatterySocForUpdate` — minimum battery SOC for firmware update
- `app/spanBetweenSendMotorMessages` — motor message timing

---

## USB HID Protocol: SMP + Dayton + TurboConnect

The USB protocol uses the **same TurboConnect encryption and command set as BLE**, wrapped in
Dayton framing (DLE/STX byte-stuffing) over SMP over USB HID. Confirmed from both
`sbc-updater-tool.exe` (Turbo Studio 2.18) and `libturbo-core.so` (Android app native lib).

```
┌─────────────────────┐
│  TurboConnect Cmds  │  Same wire IDs as BLE (0x0A00 GET_NEW_VI, 0x0804 serial, etc.)
├─────────────────────┤
│  AES-128-CTR        │  Same encryption as BLE (key from parseEncryptionKey, IV from GET_NEW_VI)
├─────────────────────┤
│  Dayton Framing     │  DLE/STX byte-stuffing, 8-bit checksum, 65-byte HID reports
├─────────────────────┤
│  SMP (Serial Mgmt)  │  Connection setup, version negotiation, baud rate
├─────────────────────┤
│  HID Transport      │  hidapi: 64-byte vendor reports, usage page 0xFF00
├─────────────────────┤
│  USB HID            │  VID=0x1915 PID=0x520C "Specialized TCDW2"
│                     │  Also checks VID=0x04D8 PID=0x0069 (Microchip, older bikes)
└─────────────────────┘
```

### HID Layer
- Device: `Specialized TCDW2` (Nordic Semiconductor VID)
- 64-byte IN/OUT reports, no report IDs, vendor usage page 0xFF00
- Library: `hidapi.dll` (`hid_open`, `hid_write`, `hid_read_timeout`)
- App classes: `HidConnectionManager`, `HidReader`, `HidWriter`

### SMP Connection Handshake

All SMP frames are **19 bytes**, written via `hid_write(handle, data, 19)`.
Byte[0] = 0x00 (HID report ID, stripped by hidapi). Bytes[1:19] = 18-byte SMP data sent to device.

**Correct order** (from decompiled `afterHidConnect` → `handleSmpSetupResponse` → `handleSmpVersionResponse`):

#### Step 1: Setup Frame
Sent immediately after HID connect (`afterHidConnect` at 0x5CA630).

```
00 12 34 01 04 00 00 00 00 ff ff 00 00 30 00 00 00 00 00
```

#### Step 2: Version Request
Sent from `handleSmpSetupResponse` (0x5CA7A0) after receiving Setup response (state==1).

```
00 12 34 01 04 00 00 00 00 ff ff 00 00 30 00 00 00 00 00
```

Breakdown:
| Offset | Bytes | Value | Notes |
|--------|-------|-------|-------|
| 0-3 | `00 12 34 01` | 0x01341200 | Setup command? |
| 4-7 | `04 00 00 00` | 4 | Parameter count? |
| 8-11 | `00 ff ff 00` | 0x00FFFF00 | Mask/range? |
| 12-15 | `00 30 00 00` | 0x00003000 | Baud rate = 12288? |
| 16-17 | `00 00` | 0x0000 | |
| 18 | `00` | 0 | |

#### Step 3: Handle Setup Response (`handleSmpSetupResponse`)
Parses SMP version (major.minor.patch) and error codes from response.

#### Step 4: Version Request (`requestVersion`)

```
00 00 00 00 00 00 00 00 00 00 00 00 00 31 00 00 00 00 00
```

| Offset | Bytes | Notes |
|--------|-------|-------|
| 0-12 | all zeros | |
| 13 | `31` | Version request command (0x31) |
| 14-18 | zeros | |

Response parsed by `handleSmpVersionResponse` (0x5CAAA0) — extracts major.minor from response.
Validates against `app/minSMPVersionMajor/Minor` and `app/maxSMPVersionMajor/Minor`.
If version in range → sends Magic Frame (step 3).

#### Step 3: Magic Frame
Sent from `handleSmpVersionResponse` after version validation passes.

```
00 00 00 00 01 ff ff ff ff ff ff ff ff ff 03 08 00 00 01
```

Breakdown (little-endian DWORDs):
| Offset | Bytes | Value | Notes |
|--------|-------|-------|-------|
| 0-3 | `00 00 00 00` | 0x00000000 | Report ID (stripped) |
| 4-7 | `01 ff ff ff` | 0xFFFFFF01 | |
| 8-11 | `ff ff ff ff` | 0xFFFFFFFF | |
| 12-15 | `ff 03 08 00` | 0x000803FF | Capabilities/features? |
| 16-17 | `00 00` | 0x0000 | |
| 18 | `01` | 1 | |

#### Step 4: Set Baud Rate (`requestSetBaudRateSlot`)

```
00 12 34 01 XX 00 00 00 00 ff ff 00 00 30 00 00 00 00 00
```

Same as setup frame but byte 4 = baud rate slot parameter (passed from app config).
`this+24` stores the baud rate value; `this+23` set to state 2.

#### Step 6: Enable Broadcast (`requestSetEnableBroadcast`)

```
00 00 00 00 00 XX 00 00 00 00 00 00 00 20 01 00 00 00 00
```

| Offset | Bytes | Notes |
|--------|-------|-------|
| 5 | `XX` | Enable flag: 0x01=enable, 0x00=disable |
| 13-14 | `20 01` | Broadcast command (0x0120 = 288) |

### Dayton Protocol Layer

"Dayton" is the internal codename for the bike communication protocol over SMP.

#### Frame Format (DaytonWriter::write — decompiled from 0x5d2620)

The writer wraps TurboConnect packets in Dayton framing with byte-stuffing:

```
Raw input: [cmd_data bytes...]
Framed:    [0x02 STX] [cmd_data with DLE stuffing] [checksum with DLE stuffing] [0x10 DLE]
```

**Building the frame:**
1. Input: command buffer `[cmd_id, sub_cmd/len, data...]` (same 20-byte TurboConnect packets as BLE)
2. Calculate **checksum**: 8-bit sum of all input bytes
3. Prepend `0x02` (STX — start of frame)
4. Append `0x10` (DLE — end of frame)
5. Before DLE: append checksum byte
6. **DLE byte-stuffing**: Any `0x10` in the data or checksum is doubled (`0x10 → 0x10 0x10`)

**HID report framing:**
1. Frame is zero-padded to fill 64-byte HID report boundaries
2. Each HID write: prepend `0x00` report ID → 65 bytes total (`hid_write(handle, buf, 65)`)
3. Large frames span multiple 65-byte HID writes
4. Report ID `0x00` is prepended before each chunk

**Special case:** Command `0x0D` (13) skips checksum debug logging.

Command buffer format: `[cmd_id, sub_cmd/len, data...]` — identical to BLE TurboConnect packets

#### Frame Parsing (DaytonReader::handleResponse)
- Validates first byte, checks for corruption at each index
- Strips DLE stuffing
- Extracts: **id** (command ID), **length**, **data**
- Verifies **cs** (checksum) against **calcCs** (calculated)
- NAK responses include `cmdId` for error tracking
- Logs: `"id: "`, `"length: "`, `"cs: "`, `"calcCs: "`, `"data: "`

#### Dayton Command IDs

| Cmd ID | Hex | Function |
|--------|-----|----------|
| 1 | 0x01 | HMI info request (DaytonHmiScanner, DaytonProtocolVersionReader) |
| 2 | 0x02 | Start DFU (DaytonDeviceFwUpdater::requestStartDfu) |
| 3 | 0x03 | DFU send page / CRC (DaytonDeviceFwUpdater::sendNextPage, sendCrc) |
| 6 | 0x06 | DFU status (DaytonDeviceFwUpdater::requestDfuStatus) |
| 8 | 0x08 | HMI write (multiplexed — activation flag, speed limit, model, bundle ID, year, bike domain, erase info) |
| 9 | 0x09 | Write timestamp (DaytonTimestampSetter) |
| 11 | 0x0B | Write timezone (DaytonTimezoneSetter) |
| 13 | 0x0D | Special handling in writer (no debug log for checksum) |
| 16 | 0x10 | Read error/event log (DaytonErrorLogReader, DaytonEventLogReader) |
| 18 | 0x12 | Erase error log (DaytonErrorLogEraser) |
| 24 | 0x18 | Motor info request (DaytonMotorScanner, DaytonMotorSettingsReader, DaytonMotorAdditionalInfoReader) |
| 25 | 0x19 | Battery info — component 0 (DaytonBatteryScanner) |
| 26 | 0x1A | Battery info — component 1 (DaytonBatteryScanner) |
| 29 | 0x1D | Write wheel circumference / gear ratio (DaytonWheelCircumferenceWriter, DaytonMotorGearRatioWriter) |
| 32 | 0x20 | Read drive param / tune / HMI additional info (DaytonDriveParamReader, DaytonTuneReader, DaytonHmiAdditionalInfoReader) |
| 33 | 0x21 | Write drive param (DaytonDriveParamWriter) |
| 34 | 0x22 | Motor calibration start/status/stop (DaytonMotorCalibration) |
| 35 | 0x23 | Radar info (DaytonRadarScanner) |

Notes:
- Command 0x08 is heavily multiplexed — many HMI write ops share it, differentiated by sub-command bytes in payload
- Commands 0x20/0x21 are the read/write drive parameter pair
- Battery scanner uses a lookup table: `[0x19, 0x1A, ...]` indexed by component type
- DFU flow: 0x02 (start) → 0x03 (send pages + CRC) → 0x06 (check status)

#### Key Classes
| Class | Purpose |
|---|---|
| `DaytonConnectionManager` | Connection lifecycle, HMI restart handling |
| `DaytonReader` | Response parser with checksum validation |
| `DaytonWriter` | Command sender with checksum calculation |
| `DaytonRequestManager` | Request/response coordination |
| `DaytonHmiScanner` | Read HMI info: HW version, FW version, BLE_BL, ST_BL, agile ID, bike SN |
| `DaytonHmiSettingsReader` | Read settings: SN, HW, account, activation, speed limit, fw bundle id |
| `DaytonMotorScanner` | Read motor info: version, release tag, SN |
| `DaytonMotorSettingsReader` | Read motor: HW, SN, ODO, speed limit, wheel circumference, type |
| `DaytonBatteryScanner` | Read battery: component type, version, MCU type |
| `DaytonBatterySettingsReader` | Read battery: FW, HW, Model, SN, SOC, SOH, Cycle, Type |
| `DaytonDriveParamReader/Writer` | Read/write drive parameters |
| `DaytonTuneReader/Writer` | Tune parameters: support, peak power, acc response, range extender, shuttle/stealth mode, beeper, overboost |
| `DaytonDeviceFwUpdater` | DFU: page-based firmware upload with CRC verification |
| `DaytonBleUpdater` | BLE firmware update (HMI + HMI2 DFU) |
| `DaytonErrorLogReader` | Error log download with ACK flow |
| `DaytonEventLogReader` | Event log with NAK error codes |
| `DaytonEncryption` | Encryption key management |
| `DaytonMotorCalibration` | Motor calibration start/stop/status |
| `DaytonRadarScanner` | Radar module info |
| `DaytonSpeedTest` | Speed test execution |
| `MultiframeReader/Writer` | Multi-packet data transfer (bike SN, motor SN) |

#### Multiframe Protocol (decompiled from 0x5c4e80 / 0x5c4530)

For data larger than a single packet, multiframe transfers use:

**First frame (MultiframeWriter::sendMultiframeMsg):**
```
[0x10] [total_length] [cmd_hi] [cmd_lo] [cmd_sub] [data...]
```
- Byte 0: `0x10` (DLE marker indicating multiframe start)
- Byte 1: Total remaining data length
- Bytes 2-3: 16-bit command ID
- Byte 4: Sub-command
- Bytes 5+: First chunk of payload data

**Continuation frames:**
Subsequent frames carry remaining data with flow control.

**MultiframeReader::processFrame:**
- Checks `frame[0] == 0x10` to identify multiframe start
- Extracts length from `frame[1]`
- Extracts command from `frame[2..3]`
- Extracts sub-command from `frame[4]`
- Flow control mechanism for reads

#### DFU (Device Firmware Update) Flow
1. `requestStartDfu` — initiate DFU mode
2. `sendNextPage` — send firmware pages
3. `requestDfuStatus` — check status after each page
4. `sendCrc` — send final CRC for verification
5. `handleDfuDataUploadFinished` — completion

#### Encryption (from libturbo-core.so decompilation)

**The USB and BLE protocols use identical AES-128-CTR encryption.**

##### Packet Encryption (TurboConnectCore::encryptPacket / decryptPacket)
20-byte TurboConnect packets are encrypted the same way as BLE:
- Bytes 0-1 (command ID): **NOT encrypted**
- Bytes 2-17 (16 bytes payload): **AES-128-CTR encrypted**
- Bytes 18-19 (CRC16): **NOT encrypted** (added/checked separately)

##### isEncryptablePacket
A packet is encrypted if ALL of:
- Non-empty
- First byte != `0x0A` (10) — `GET_NEW_VI` family is always plaintext
- Not the pattern `0xF8 0xFF` — error/NAK responses are always plaintext

##### Identification Sequence (initFullSteps → processStepTCX2)

The connection handshake exchanges 7 parameters in order. Each step sends a read request
for the BikeParameter, processes the response, then advances to the next step.
Sequence from `IdentificationSequence::initFullSteps`: `[305, 315, 369, 14, 313, 334, 295, -1]`

| Step | BikeParam | Name | Wire Command | Purpose |
|------|-----------|------|-------------|---------|
| 0 | 305 | SYSTEM_GET_NEW_VI | 0x0A00 | Session IV (plaintext, not encrypted) |
| 1 | 315 | SYSTEM_HMI_PROTOCOL_VERSION | 0x0A01 | Protocol version negotiation |
| 2 | 369 | SYSTEM_STATE | 0x0801† | System state check |
| 3 | 14 | BATTERY1_FIRMWARE | 0x05F3† | Battery firmware version |
| 4 | 313 | SYSTEM_HMI_HW_VERSION | 0x0807 | HMI hardware version (key exchange happens here) |
| 5 | 334 | SYSTEM_MOTOR_TYPE | 0x00FD† | Motor type identification |
| 6 | 295 | SYSTEM_EBIKE_SERIAL_NUMBER | 0x0804 | Bike serial number |
| 7 | -1 | (end sentinel) | — | Sequence complete |

†Wire commands for SYSTEM_STATE, BATTERY1_FIRMWARE, and SYSTEM_MOTOR_TYPE vary by protocol
revision (reported in step 1). Values shown are the most common across TCX2 revisions.
Alternative wire commands found in binary:
- SYSTEM_STATE: 0x0801 (58 tables), 0x012C (46), 0x00FA (27)
- BATTERY1_FIRMWARE: 0x05F3 (58), 0x0026 (58)
- SYSTEM_MOTOR_TYPE: 0x00FD (86), 0x0107 (28), 0x08D1 (16)

Wire commands 0x0A00 and 0x0A01 are consistent across all 58 protocol revision tables.
Wire commands 0x0804 and 0x0807 are consistent across all TCX2 revisions (Rx12–Rx34).

The BikeParameter enum `id` field (from Java `BikeParameter.kt`) maps to the native
`getBikeParameterAsString` array index. The wire command is looked up in a per-protocol-revision
mapping tree at `CommonProtocol+40` (populated by `ProtocolRx{NN}TCX2` constructors via
`makeProtocolTCX2`). The `encode` function performs this lookup; `encodeParameterId` converts
the uint16 wire command to 2 bytes big-endian for the packet header.

##### Key Exchange (IdentificationSequence::processStepTCX2)
During the TCX2 identification sequence (step 4, SYSTEM_HMI_HW_VERSION):
1. HMI sends a 64-char base64-encoded string (at offset 704 in IdentificationSequence)
2. `parseEncryptionKey` decodes it:
   - Base64-decode → raw bytes
   - First 16 bytes = encrypted key
   - Remaining bytes = IV for key decryption
   - Production key (at offset 16 in IdentificationSequence) decrypts the key
   - `decryptByteVector(productionKey, encryptedKey, iv)` → session key
3. Session key stored at `ProtocolSession+24` (16 bytes)
4. `ProtocolSession+48` = encryption enabled flag (set to 1)

##### Session IV (SYSTEM_GET_NEW_VI, BikeParameter 305)
Step 0 of the identification sequence. The `GET_NEW_VI` response provides the session IV:
- Response data stored at `ProtocolSession+56`
- `ProtocolSession+80` = IV ready flag (set to 1)
- Wire ID `0x0A00` — always plaintext (first byte 0x0A bypasses encryption)

##### Protocol Revision Tables (ProtocolRx{NN}TCX2)
Each HMI firmware reports a protocol revision (0x12–0x34+) during identification step 1.
The app selects the matching `ProtocolRx{NN}TCX2` class via `makeProtocolTCX2(revision)`.
Each revision class is a CommonProtocol subclass with its own BikeParameter→wire command
mapping. 25 TCX2 revisions exist: Rx12, Rx13, Rx14, Rx1D, Rx1F, Rx20, Rx21, Rx23, Rx24,
Rx25, Rx26, Rx28, Rx29, Rx2A, Rx2B, Rx2C, Rx2D, Rx2E, Rx2F, Rx30, Rx31, Rx32, Rx33, Rx34.

##### BikeParameter Enum
Defined in Java (`BikeParameter.kt`) as `(name, ordinal, id)`. The `id` field is the
index into the native `getBikeParameterAsString` array (424 entries at `0x2781f8` in
libturbo-core.so). Key parameters not in the Java enum (native-only):
- id 305 = SYSTEM_GET_NEW_VI
- id 315 = SYSTEM_HMI_PROTOCOL_VERSION

##### Protocol Session Types (from libturbo-core.so RTTI)
- `ProtocolSessionTCU1` — TCU1 (older bikes, Microchip VID 0x04D8:0x0069)
- `ProtocolSessionTCX2` — TCX2 (current generation, Nordic VID 0x1915:0x520C)
- `ProtocolSessionTCX3` — TCX3 (touchscreen HMI on high-end models)
- `ProtocolSessionTCX4` — TCX4 (exists in code, no known hardware)

##### pack() / unpack() Flow (ProtocolSessionTCX2)
**pack** (send):
1. Add CRC16 to packet → 20 bytes (`decorateCommandWithCRC16`)
2. If encryption enabled AND key available AND packet is encryptable:
   - `encryptPacket(key@session+24, iv@session+56, packet)` → encrypted 20 bytes
3. Hand to Dayton framing layer (DaytonWriter)

**unpack** (receive):
1. If encryption enabled AND key available AND packet is encryptable:
   - `decryptPacket(key@session+24, iv@session+56, packet)` → decrypted 20 bytes
2. Remove/verify CRC16 (`undecorateCommandWithCRC16`)
3. Extract command ID and data

##### AES Implementation (encryptByteVector / decryptByteVector)
Uses tiny-AES-c library:
```c
AES_init_ctx_iv(ctx, key, iv);
AES_CTR_xcrypt_buffer(ctx, buffer, length);
```
CTR mode is self-inverse — encrypt and decrypt are the same operation.

#### Common Wire Commands (TCX2, all revisions)
| Wire ID | BikeParam | Name | Notes |
|---------|-----------|------|-------|
| 0x0A00 | 305 | SYSTEM_GET_NEW_VI | Session IV, always plaintext |
| 0x0A01 | 315 | SYSTEM_HMI_PROTOCOL_VERSION | Protocol version |
| 0x0804 | 295 | SYSTEM_EBIKE_SERIAL_NUMBER | Bike serial (16 bytes ASCII) |
| 0x0807 | 313 | SYSTEM_HMI_HW_VERSION | HMI HW version + key exchange |
| 0xF8FF | — | NAK/Error | Always plaintext |

#### Key Classes
| Class | Purpose |
|---|---|
| `DaytonEncryption` | Qt wrapper for encryption state management |
| `DaytonEncryptionKeyReader` | Reads encryption key from HMI via Dayton protocol |
| `DaytonEncryptionKeyLocker` | Locks/manages encryption keys on HMI |
| `TurboConnectCore::ProtocolSession` | Base session with encrypt/decrypt |
| `TurboConnectCore::ProtocolSessionTCX2` | TCX2-specific pack/unpack with AES-128-CTR |
| `TurboConnectCore::IdentificationSequence` | Key exchange during connection setup |
| `TurboConnectCore::CommonProtocol` | BikeParam→wire mapping, encode/decode |
| `TurboConnectCore::ProtocolRx{NN}TCX2` | Per-revision CommonProtocol subclass |

---

## 2025 Bike USB Compatibility (TCDW2 FW 14.0)

**TCDW2** = Turbo Connect Display Wireless 2. It's the bike's head unit/display. USB-C port for:
- Charging display's internal battery
- Connecting to Turbo Studio (dealer-only service tool)

### Device Identity
- USB: VID=0x1915 PID=0x520C "Specialized TCDW2" (Nordic nRF)
- BLE: `WSBC001025240X` advertising as standard TurboConnect
- FW Revision: **14.0**, SW Revision: **5.43.0**
- USB serial: `000000000000` (all zeros — default/unconfigured)
- HID: 64-byte IN/OUT, vendor page 0xFF00, no report IDs

### Protocol Versions (from BLE wire ID 0x0A01)
- BLE protocol: **0x33** (51)
- USB protocol: **0x29** (41)

### USB Status (tested 2026-10-02)
**The 2025 TCDW2 does NOT respond to any USB protocol variant.** Exhaustively tested:
- SMP SETUP/VERSION/MAGIC frames (all orderings, exact 19B and padded 64B)
- TurboConnect packets (GET_NEW_VI 0x0A00, protocol query 0x0A01)
- Nordic DFU (SET_PRN, PING, MTU request)
- MCUmgr SMP (CBOR echo, with/without length prefix)
- Dayton frames (STX/DLE framing)
- Every 1-byte prefix value (0x01–0xFF)
- Length-prefixed variants, serial-prefixed variants
- SET_REPORT control transfer (STALLed), GET_REPORT (empty)
- Vendor-specific control requests (STALLed)
- USB device reset, SET_IDLE, SET_PROTOCOL
- Simultaneous BLE+USB (USB still silent)
- All writes ACKed at USB level but application ignores them

**CORRECTED understanding (based on Turbo Studio v2.18.609 deep decompilation):**

The SMP protocol is NOT for the TCDW2 — it's for a separate dealer hardware device:

**Architecture:**
```
PC ─── USB ──→ TCU (SMP Box) ─── CAN bus ──→ TCDW2 / Motor / Battery
                (0x1915:0x520C/D/E)             (bike's internal bus)
                (0x0483:0x572B)
                (0x04D8:0x0069)
```

- **TCU (Turbo Connect Unit)** = external USB-to-CAN bridge dongle provided to dealers
  - Hardware variants: "TCUArterytek" (Artek MCU), Nordic nRF, STMicro, Microchip (legacy)
  - Runs SMP protocol over USB HID → bridges to bike's CAN bus
  - VID/PID depends on hardware variant
- **TCDW2 (Turbo Connect Display Wireless 2)** = the bike's display/HMI
  - Sits on the CAN bus (internal to the bike)
  - Its USB-C port uses a DIFFERENT, unknown protocol
  - Shares VID 0x1915 with the TCU because both use Nordic nRF SDK defaults

The SMP handshake (SETUP → VERSION → MAGIC → BAUD_RATE → BROADCAST) configures
the TCU's UART bridge to the CAN bus. The baud rate setting and broadcast enable
are for the serial link between the TCU and the bike's CAN bus, not for the TCDW2.

**Turbo Studio connection flow:**
1. Login (server auth) — gates features/reporting, NOT the USB protocol
2. SmpConnectedBikeDetector scans VID/PIDs for TCU (not TCDW2)
3. SMP handshake with TCU → virtual serial port established
4. SmpCompatibleBikeDetector waits for "Dayton Hmi detected" (CAN message from bike)
5. DaytonConnectionManager takes over → Dayton-framed TurboConnect packets
6. Encryption keys negotiated AFTER connection (not a prerequisite)

**SOLVED: TCDW2 USB-C speaks Dayton protocol directly!**

The TCDW2 accepts Dayton-framed commands directly over USB HID — no TCU needed.
The earlier tests failed because:
1. SMP frames were for the dealer TCU, not the TCDW2
2. Our `dayton_frame()` used just STX (0x02), but the real framing needs DLE STX (0x10 0x02)
3. The Dayton frame format is NOT traditional byte-stuffed serial framing — it's a
   fixed 64-byte HID report with DLE STX header and zero padding

**TCDW2 USB Dayton Frame Format:**
```
Byte layout (64-byte HID report, no HID Report ID):
  [0x10] [0x02] [cmdId] [len_lo] [len_hi] [data * len] [checksum] [zero-pad to 64]

  DLE stuffing: any 0x10 in payload becomes 0x10 0x10
  Checksum = sum(cmdId + len_lo + len_hi + data) & 0xFF
  Multi-packet: if payload > ~58 bytes, continuation packets follow without DLE STX header
```

**NAK response format:**
```
  cmdId=0xFF, length=2, data=[original_cmd, error_code]
  Error codes: 0x02=unknown cmd, 0x03=bad param, 0x05=need data, 0x07=?, 0x08=?
```

**Discovered USB Dayton commands:**

| Cmd  | Data   | Response | Meaning |
|------|--------|----------|---------|
| 0x01 | type=0 | `00 05 2b 00 0e` | FW version (5.43.0.14) |
| 0x01 | type=1 | `A.3.4` | Hardware version |
| 0x01 | type=2 | `WSBC001025240X` | Bike serial number |
| 0x01 | type=3 | `195858` | HMI serial number |
| 0x01 | type=4 | `2026` | Model year |
| 0x01 | type=5 | `20mph` | Speed class |
| 0x01 | type=6 | 65 bytes 0xFF | BLE address (multi-packet) |
| 0x01 | type=7 | `48 15 01 00` | Unknown (48=72, 0x115=277?) |
| 0x01 | type=8 | `f9 ec c9 04` | Unknown (epoch time?) |
| 0x01 | type=9 | `0e 00 00 00` | Unknown (14 decimal) |
| 0x01 | type=10| `33 29` | USB protocol version (0x29=41, BLE=0x33=51) |
| 0x01 | type=11| `urban` | Bike category |
| 0x01 | type=12| `01` | HMI activation flag? |
| 0x01 | type=13| `00` | HMI service flag? |
| 0x01 | type=14| `00` | Lock status? |
| 0x01 | type=15| `01` | Another flag |
| 0x02 | `00`   | ACK (empty) | Write/ACK command |
| 0x05 | (none) | 12 bytes | Timestamp/status |
| 0x06 | (none) | `07 aa` | Status register |
| 0x06 | `00`   | `ff ff` | Status register (different sub-cmd) |
| 0x0A | (none) | 4 bytes | Epoch timestamp |
| 0x0B | `00`   | ACK (empty) | Unknown command |
| 0x0C | (none) | `f0` | Flags/status byte |
| 0x0C | `00`   | `00` | Flags/status byte (different sub) |
| 0x0E | (none) | 6 bytes | Multi-value status |
| 0x1B | (none) | `00 00` | Status register |

Key fact: **USB and BLE use different protocol layers but access the same bike data.**
USB uses Dayton framing directly on the HMI, while BLE uses TurboConnect protocol
with AES-128-CTR encryption. The Dayton protocol is the OEM layer from Dayton
Industrial Co., Ltd. (Hong Kong), the actual manufacturer of the TCDW2 display.

### BLE Communication (working)
BLE uses TurboConnect protocol with AES-128-CTR encryption. See `turbo_connect.py`.

Key wire IDs discovered:
| Wire ID | Encrypted | Content |
|---------|-----------|---------|
| 0x0A00 | No | GET_NEW_VI — returns session IV (16 bytes) |
| 0x0A01 | No | Protocol versions: BLE=0x33, USB=0x29 |
| 0x0800 | Yes | System info |
| 0x0801 | Yes | System state: 0=OFF, 1=ON, 2=STANDBY, 3=READY, 4=ERROR |
| 0x0802 | Yes | System config flags |
| 0x0803 | Yes | System config flags 2 |
| 0x0804 | Yes | Serial number (ASCII) |
| 0x0805 | Yes | Model string (e.g. "202620mph") |
| 0x0806 | Yes | FW version info |
| 0x0807 | Yes | HW version (e.g. "A.3.4") |
| 0x0808 | Yes | Component info |
| 0x0809 | Yes | Bike category (e.g. "urban") |
| 0x080D | Yes | Speed/power config |
| 0x080E | Yes | Config flags |
| 0x080F | Yes | Telemetry enable/disable (write 0x01/0x00) |
| 0x0900 | Yes | Status byte (0x01) |
| 0x0B00 | Yes | Additional info |

### BLE GATT Services
| Service UUID | Purpose |
|---|---|
| 0x180A (standard) | Device Information: Manufacturer, FW Rev, SW Rev |
| 0x0001-TURBO | Request/Response (chars 0x0011 notify, 0x0021 write) |
| 0x0002-TURBO | Command (chars 0x0012 notify, 0x0022 write) |
| 0x0003-TURBO | Data/Telemetry (chars 0x0013 notify, 0x0023 write) |

TURBO UUID base: `0000XXXX-3731-3032-494d-484f42525554`

---

## Mobile App Firmware Update (OTA) Flow

Reverse-engineered from Specialized Android app v1.72.1 (APK decompiled with jadx).
The app uses the TurboConnect SDK (`com.specialized.turboconnect`) for BLE communication and firmware updates.

### API Base URLs
| Environment | v1 Base URL | v2 Base URL |
|---|---|---|
| Production | `https://api.specialized.com/` | `https://apigw.specialized.com/` |
| Staging | `https://api-staging.specialized.com/` | `https://api.staging.specialized.com/` |

Note: Turbo Studio uses `sbc-gateway-prod.specialized.com` — a different gateway than the mobile app.

### Authentication
- OAuth2 Bearer token: `Authorization: Bearer {accessToken}`
- Token managed by `TokenAuthenticator` → `AuthenticationUseCase` → stored as `AccessToken` in local DB
- Token refresh handled by `ExpireTokenAuthenticator` (OkHttp authenticator)
- Request headers added by interceptor chain:
  - `User-Agent: Android-{SDK_INT}-({manufacturer}-{model})`
  - `Accept-Language: {locales with q-values}`
  - `Accept: application/json`
  - `Content-Type: application/json`

### OTA Download Flow

#### Step 1: Get Bike's Agile ID
The agile ID is fetched from the cloud using the bike's serial number (read from BLE):
```
GET {base}/mc-bike-settings-service/bike_settings/?bikeSN={serialNumber}&settingType=PRODUCTION&sort=createDate,DESC&size=1
```
Returns a `BikeSettingsResponse` containing the production record with the agile ID.
The bike serial number is read from BLE via TurboConnect protocol.

#### Step 2: Look Up Bike Model
```
GET {base}/mc-component-service/bike_models/by_agile_id/{agileId}
```
Returns `BikeModelDTO`:
```json
{
  "id": 12345,
  "name": "Turbo Vado 5.0 IGH",
  "year": "2025",
  "variant": "...",
  "description": "...",
  "speedLimit": "...",
  "componentSystemId": 67890,
  "productionStart": "...",
  "productionEnd": "...",
  "descriptionUrl": "...",
  "sbcServiceUrl": "...",
  "agileId": 11111,
  "productId": null,
  "wheelCircumference": null,
  "minWheelCircumference": null,
  "bikeFamily": "...",
  "bikeDomain": "...",
  "chainringSize": null,
  "cassetteHighSize": null,
  "cassetteLowSize": null,
  "antiTamperingActive": null,
  "cassetteSmallestSprocket": null,
  "cassetteBiggestSprocket": null
}
```

#### Step 3: Get Firmware Bundles
```
GET {base}/mc-component-service/firmware_bundles/by_component_system/{componentSystemId}?allAllowedStatuses=true
```
Returns `List<FirmwareBundleDTO>`:
```json
[{
  "id": 99999,
  "componentSystemId": 67890,
  "componentSystemName": "...",
  "description": "...",
  "descriptionUrl": null,
  "updateSequence": null,
  "releaseStatus": "RELEASED",
  "components": [
    {
      "id": 1,
      "category": "HMI",
      "manufacturer": "Specialized",
      "variant": "TCDW2",
      "type": "display",
      "firmware": {
        "id": 5001,
        "version": "14.0",
        "link": "file-service/rest/files/download/abc123",
        "description": "TCDW2 firmware"
      }
    },
    {
      "id": 2,
      "category": "MOTOR",
      "manufacturer": "...",
      "variant": "...",
      "type": "motor",
      "firmware": {
        "id": 5002,
        "version": "...",
        "link": "file-service/rest/files/download/def456",
        "description": "Motor firmware"
      }
    }
  ],
  "maxInstallCount": null,
  "maxInstallCountOta": null,
  "currentInstalls": null,
  "currentInstallsOta": null,
  "createDate": "...",
  "updateDate": "...",
  "skipMotorUpdate": false
}]
```

#### Step 4: Get Signed Download URL
For each firmware component, the app calls:
```
GET {firmware.link}?presignedUrl=true
```
Where `firmware.link` is the value from the `Firmware` object (used as `@Url` parameter,
resolving against the Retrofit base URL `{base}/file-service/`).

Returns `SignedUrlDTO` (serialized as `FileServiceSignedUrlDTO`):
```json
{
  "signedUrl": "https://storage.googleapis.com/...?X-Goog-Signature=..."
}
```

#### Step 5: Download Firmware Binary
```
GET {signedUrl}
```
Streaming download of the firmware binary file (`.bin`).

### Firmware File Categories
From the app's file validation regexes (`OtaRepository.saveFirmwareFilesForComponent`):
| Pattern | Component |
|---|---|
| `^ST.*\.bin$` | STM32 microcontroller firmware |
| `^ble.*\.bin$` | BLE (Nordic nRF) firmware |
| `^eBike.*\.bin$` | eBike system / motor firmware |
| `^net_core.*\.bin$` | Network core (SoftDevice?) firmware |
| `^app_update.*\.bin$` | Application update firmware |
| `^.*\.bin$` | Catch-all for any .bin file |

### Component Categories (from BikeSettingsDTO serializer)
The bike tracks firmware versions for these components:
- `motorFirmware` — Motor controller
- `hmiFirmware` — HMI (TCDW2 display)
- `hmiCanFirmware` — HMI CAN bus firmware
- `batteryFirmware` — Primary battery
- `extBatteryFirmware` — External/range extender battery
- `nodeFirmware` — Network node
- `otherFirmware` — Other components
- `firmwareBundleId` — Currently installed bundle ID
- `envioloFirmware` — Enviolo hub
- `smartJunctionBoxFirmware` — Smart junction box
- `batteryLockFirmware` — Battery lock
- `frameLockFirmware` — Frame lock

### Key Classes (from jadx decompilation)
| Class | Purpose |
|---|---|
| `OtaRepository` | Orchestrates the full OTA flow |
| `OtaRemoteDataSource` | Makes API calls for firmware |
| `OtaLocalDataSource` | Local DB caching of firmware data |
| `FirmwareBundleService` | Retrofit: `GET by_component_system/{id}` |
| `FirmwareFileLinkService` | Retrofit: `GET @Url ?presignedUrl=true` |
| `BikeModelService` | Retrofit: `GET by_agile_id/{id}` |
| `FileService` | Retrofit: `GET @Url` (streaming download) |
| `TokenInterceptor` | Adds `Authorization: Bearer` header |
| `BasicInterceptor` | Adds User-Agent, Accept, Content-Type |
| `EndpointSettings` | Maps environment → base URL |
| `UrlProvider` | Constructs full API URLs |
| `OtaService` (Android) | Background service for OTA |
