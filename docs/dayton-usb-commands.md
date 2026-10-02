# Dayton USB HID Protocol — Complete Command Reference

Reverse-engineered from Specialized Turbo Studio v2.18.609 (IDA decompilation of
`DaytonReader`, `DaytonWriter`, and all `Dayton*Writer`/`Dayton*Reader` classes).

## Device

- **TCDW2** (Turbo Connect Display Wireless 2)
- Manufactured by **Dayton Industrial Co., Ltd.** (Hong Kong), FCC ID `O4GTCDW2`
- Nordic nRF chip, VID=`0x1915`, PID=`0x520C`
- HID descriptor: Usage Page `0xFF00`, Usage `0x01`, NO report ID, 64 bytes IN + 64 bytes OUT

## Frame Format

```
[DLE=0x10][STX=0x02][DLE-stuffed payload][zero-pad to 64 bytes]
```

**Payload** (before DLE stuffing):
```
[cmdId:1][length_lo:1][length_hi:1][data:length bytes][checksum:1]
```

- **Checksum** = `(cmdId + length_lo + length_hi + sum(data)) & 0xFF`
- **DLE stuffing**: any `0x10` byte in the payload becomes `0x10 0x10`
- **Multi-packet**: continuation packets follow without DLE STX header
- All frames are zero-padded to exactly 64 bytes

## NAK Response

- cmdId = `0xFF`
- length = 2
- data = `[original_cmd, error_code]`

Error codes (from IDA decompilation of error code map initializer at 0x487510):
| Code | Meaning |
|------|---------|
| 0x00 | No error |
| 0x01 | Sequence error |
| 0x02 | Unknown command |
| 0x03 | Command error |
| 0x04 | Timeout |
| 0x05 | Data error |
| 0x06 | Busy |
| 0x07 | Data not found |
| 0x08 | **Invalid state** — HMI is not in the correct mode for this operation |
| 0x09 | Battery too low |
| 0x0A | Unknown motor error |
| 0x0B | Hmi in bootloader |
| 0x0C | Crc error |
| 0x0D | Unknown error |
| 0x0E | Internal battery too low |
| 0x0F | Battery is charging |
| 0x10 | Authentication failed |

---

## Command Table

### cmd 0x01 — HMI Info Read

Read HMI information by type. Data = `[info_type]`.

| Type | Name | Response |
|------|------|----------|
| 0x00 | HMI serial | String (e.g., `195858`) |
| 0x01 | HW version | String (e.g., `A.3.4`) |
| 0x02 | Unknown | Bytes |
| 0x03 | Model year | String (e.g., `2026`) |
| 0x04 | Category | String (e.g., `urban`) |
| 0x05 | Speed limit string | String (e.g., `20mph`) |
| 0x06 | Bike serial | String (e.g., `WSBC001025240X`) — **multi-packet** |
| 0x07 | Unknown | Bytes |
| 0x08 | Unknown | Bytes |
| 0x09 | Unknown | Bytes |
| 0x0A | Unknown | Bytes |
| 0x0B | BLE protocol ver | Byte (e.g., `0x33` = 51) |
| 0x0C | USB protocol ver | Byte (e.g., `0x29` = 41) |
| 0x0D (13) | Activation flag | 2 bytes |
| 0x0E | Unknown | Bytes |
| 0x0F | Unknown | Bytes |

Source: `DaytonHmiInfoAction::handleMsg` / Turbo Studio HMI info enum

### cmd 0x02 — Start DFU

DFU (Device Firmware Update) initiation. Returns ACK.

### cmd 0x03 — Write DFU Page

DFU firmware page write.

### cmd 0x05 — Get BLE MAC

Returns BLE MAC address (12 bytes of status/timestamp data).

### cmd 0x06 — Read DFU Status

Returns DFU status data (variable length).

### cmd 0x07 — DFU Supporting Info Required

DFU prerequisite information.

### cmd 0x08 — Write HMI Info

Write HMI information. Data = `[info_type, value_bytes...]`.

**IMPORTANT: Erase-before-write protocol!**
Turbo Studio sends an **erase command** before each HMI write:
1. **Erase**: `cmd 0x08, data=[info_type, 0x6B, 0xAE, 0x1F, 0xE4]` (magic = 0xE41FAE6B)
2. **Write**: `cmd 0x08, data=[info_type, new_value_bytes...]`

The erase step clears the existing field. Without it, the HMI may return
**NAK 0x08 "Invalid state"**.

Source: `DaytonHmiWriteInfoAction::requestEraseInfo` at 0x8FFDF0,
state machine in `DaytonHmiWriteInfoAction::handleMsg` at 0x8FFC80.

| Type | Name | Data Format | Source |
|------|------|-------------|--------|
| 0x05 | Speed limit string | 8 bytes UTF-8 (e.g., `"28mph\x00\x00\x00"`) | `DaytonHmiSpeedLimitWriter` |
| 0x06 | Bike activation | activation data + deadline | `DaytonHmiBikeActivationWriter` |
| 0x0D (13) | Activation flag | 1 byte flag value | `DaytonHmiActivationFlagWriter` |
| 0x11 (17) | China beeper flag | 1 byte flag value | `DaytonChinaBeeperFlagWriter` |

Source: `DaytonHmiSpeedLimitWriter::requestWriteInfo` at 0x909AE0,
`DaytonHmiActivationFlagWriter::requestWriteActivationFlag` at 0x89A6C0,
`DaytonChinaBeeperFlagWriter::writeChinaBeeperFlag` at 0x895A70

### cmd 0x09 — Set Real Time Clock

Sets the HMI real-time clock.

### cmd 0x0A — Read Real Time Clock

Returns 4-byte epoch timestamp from HMI RTC.

### cmd 0x0B — Set Time Zone

Sets the HMI timezone. Returns ACK.

### cmd 0x0C — Read Time Zone

Returns 1 byte timezone data.

### cmd 0x0D — Read Encryption Key

Returns the BLE encryption key.

### cmd 0x0E — Read Battery Internal Voltage

Returns 6 bytes of battery voltage data.

### cmd 0x10 (16) — Start Read Event Log

Initiates event log read sequence.

### cmd 0x11 (17) — Read Event Log

Reads event log data (after cmd 0x10).

### cmd 0x12 (18) — Erase Event Log

Erases the event log.

### cmd 0x18 (24) — Get Motor Info

Read motor information by sub-command byte. Data = `[sub_cmd]`.

| Sub | Name | Source |
|-----|------|--------|
| 0x00 | Motor status | Live motor data |
| 0x01 | Motor config | Config bytes |
| 0x02 | Unknown | Data |
| 0x03 | Motor firmware | String (e.g., `E06855-200250415-1-0007`) |
| 0x04 | Unknown | Data |
| 0x05 | Motor serial | String (e.g., `36298100040325000000`) |
| 0x06 | Motor speed limit | 2 bytes LE = speed × 10 km/h (e.g., 330 = 33.0 km/h) |
| 0x07 | Unknown | Data |
| 0x08 | Unknown | Data |

Source: `DaytonMotorLegacySpeedLimitReader` at 0x911D50 (sub 0x06)

### cmd 0x19 (25) — Get Main Battery Info

Reads main battery information.

### cmd 0x1A (26) — Get Extender Battery Info

Reads range extender battery info.

### cmd 0x1B (27) — Read Bike Speed

Returns 2 bytes of live bike speed data.

### cmd 0x1C (28) — System Operation

System-level operations (reset, etc). Returned empty response in probe.

### cmd 0x1D (29) — Write Motor Info

Write motor parameters.

### cmd 0x1E (30) — Read Torque Info

Reads torque sensor data.

### cmd 0x20 (32) — Drive Parameter Read

Read a motor/drive parameter by sub-command byte. Data = `[sub_cmd]`.

| Sub-Cmd | Name | Source |
|---------|------|--------|
| 0x23 (35) | secondaryMaxSpeedLimit | `DaytonMotorSecondaryMaxSpeedLimitReader::sendCommand` at 0x89F850 |
| 0x28 (40) | secondaryMaxSpeedDefault | `DaytonMotorSecondaryMaxSpeedDefaultReader::sendCommand` at 0x89EB80 |
| (others) | Various drive params | `DaytonDriveParamReader::sendCommand` via name→subcmd map |

The generic `DaytonDriveParamReader` maps parameter name strings (like `maxSpeedHmi`, `maxSpeed`, `beeperMode`, `limpMode`) to sub-command bytes via an internal QMap. The dedicated reader classes above hardcode their sub-command bytes.

### cmd 0x21 (33) — Drive Parameter Write

Write a motor/drive parameter. Data = `[sub_cmd, value_bytes...]`.

| Sub-Cmd | Name | Length | Source |
|---------|------|--------|--------|
| 0x17 (23) | limpMode | 2 (sub_cmd + value) | `DaytonLimpModeSetter::requestWriteLimpMode` at 0x9009D0 |
| 0x23 (35) | secondaryMaxSpeedLimit | 2 (sub_cmd + value) | `DaytonMotorSecondaryMaxSpeedLimitWriter::sendCommand` at 0x89F210 |
| 0x28 (40) | secondaryMaxSpeedDefault | 2 (sub_cmd + value) | `DaytonMotorSecondaryMaxSpeedDefaultWriter::sendCommand` at 0x89E5A0 |
| (others) | Various drive params | varies | `DaytonDriveParamWriter::sendCommand` via name→subcmd map |

The generic `DaytonDriveParamWriter` maps parameter name strings to sub-command bytes and builds the data payload from a QVariant list. The dedicated writer classes above hardcode their sub-command bytes.

### cmd 0x22 (34) — Motor Calibration

Motor calibration operations.

### cmd 0x23 (35) — Get Radar Info

Read radar sensor info.

### cmd 0x24 (36) — Set Radar Info

Write radar sensor settings.

### cmd 0x25 (37) — Get Enviolo Info

Read Enviolo (continuously variable hub) info.

### cmd 0x26 (38) — Set Enviolo Info

Write Enviolo settings.

### cmd 0x27 (39) — Start Read Ride Records

Initiates ride record read sequence.

### cmd 0x28 (40) — Read Ride Records

Reads ride record data (after cmd 0x27).

### cmd 0x2B (43) — Get Smart Junction Box Info

Read SJB (Smart Junction Box) information.

### cmd 0x30 (48) — Poll Battery Management System

BMS polling command.

### cmd 0xF0 (240) — Read Encryption Key Info

Read encryption key metadata.

### cmd 0xF1 (241) — Read Encryption Key

Read the actual encryption key.

### cmd 0xF8 (248) — Start Read Data Flash

Initiate flash memory read.

### cmd 0xF9 (249) — Read Data Flash

Read flash memory data.

### cmd 0xFA (250) — Erase Flash

Erase flash memory.

### cmd 0xFB (251) — Start Write Flash

Initiate flash memory write.

### cmd 0xFC (252) — Write Flash

Write flash memory data.

### cmd 0xFD (253) — Test Mode

Enter/exit test mode. Used for factory/dealer test mode activation.
Test mode allows the bike to operate without normal restrictions for
a configurable duration (set via Turbo Studio calendar UI).

### cmd 0xFF — NAK

Error response. See NAK section above.

---

## Speed-Related Architecture

The speed limit system has multiple layers:

1. **HMI Speed Limit String** (cmd 0x08, type 0x05): The display string like `"20mph"`, `"28mph"`, `"25kph"`, etc. Written to the TCDW2's internal storage. This controls what the HMI displays.

2. **Motor Secondary Max Speed Limit** (cmd 0x21, sub 0x23): A numeric speed limit sent to the motor controller via the HMI. This is the actual motor speed cap.

3. **Motor Secondary Max Speed Default** (cmd 0x21, sub 0x28): The default/factory speed limit for the motor.

4. **Legacy Motor Speed Limit** (cmd 0x18): Older protocol path for reading the motor speed limit directly.

5. **Drive Parameters** (cmd 0x20/0x21): Generic read/write for various motor parameters including `maxSpeedHmi`, `maxSpeed`, `beeperMode`, `limpMode`, etc.

### Known Speed Classes

From Turbo Studio regex and config:
```
20mph | 25kph | 28mph | 25kphTW | 25kphJP | 15kph | 10mph
```

Feature flag: `multiclass_28mph` — allows switching between speed classes.

### Activation & Factory Mode

- **Activation flag** (cmd 0x08, type 0x0D): Controls bike activation status. Read first via cmd 0x01 type 0x0D, then write via cmd 0x08 type 0x0D.
- **Bike activation writer** (`DaytonHmiBikeActivationWriter`): Handles activation/deactivation flow.
- **Factory mode**: Turbo Studio has `FACTORY` status, `Request factory login`, factory API endpoints. The factory login appears to be server-authenticated, not a local USB command.

---

## Drive Parameter Sub-Command Map (Partial)

Confirmed from IDA decompilation:

| Sub-Cmd | Byte | Parameter Name | R/W |
|---------|------|---------------|-----|
| 0x17 | 23 | limpMode | W |
| 0x23 | 35 | secondaryMaxSpeedLimit | R/W |
| 0x28 | 40 | secondaryMaxSpeedDefault | R/W |

**Still unknown** (need to probe or find in the QMap initialization):
- maxSpeedHmi
- maxSpeed  
- speedClassName
- beeperMode
- rawMotorSpeedLimit
- bikeActivationValue

The generic DaytonDriveParamReader/Writer uses a QMap stored at global `dword_E603D0` in Turbo Studio that maps QString parameter names to sub-command bytes. This map is populated per-bike-model in configuration classes (hundreds of model-specific functions in the 0x400000-0x7D0000 range).

---

---

## Live Device Probe Results (2026-10-02)

Bike: Turbo Vado, serial `WSBC001025240X`, speed class `20mph`, category `urban`

### HMI Info (cmd 0x01) — Corrected Type Mapping

| Type | Actual Content | Raw Data (after type echo) |
|------|---------------|---------------------------|
| 0x00 | HMI serial (binary) | `05 2b 00 0e` |
| 0x01 | HW version | `"A.3.4"` |
| 0x02 | Bike serial | `"WSBC001025240X"` |
| 0x03 | HMI serial (string) | `"195858"` |
| 0x04 | Model year | `"2026"` |
| 0x05 | **Speed limit string** | `"20mph"` |
| 0x06 | (multi-packet) | 65+ bytes, spans 2 HID reports |
| 0x07 | Unknown | `48 15 01 00` |
| 0x08 | Timestamp? | `f9 ec c9 04` |
| 0x09 | Unknown | `0e 00 00 00` |
| 0x0A | Protocol versions | BLE=0x33 (51), USB=0x29 (41) |
| 0x0B | Category | `"urban"` |
| 0x0C | Unknown flag | `01` |
| 0x0D | **Activation flag** | `00` (not activated) |
| 0x0E | Unknown flag | `00` |
| 0x0F | Unknown flag | `01` |

### Motor Info (cmd 0x18) — Full Sub-Command Dump

| Sub | Content | Data |
|-----|---------|------|
| 0x00 | Motor status | `00 01` — 1 byte, motor state flag | READ-ONLY |
| 0x01 | Motor config | `01 08 06 00 52` — [8, 6, 0, 82] | **WRITABLE** |
| 0x02 | Motor serial | `"36298100040325000000"` (ASCII string) | READ-ONLY |
| 0x03 | Firmware ID | `"E06855-200250415-1-0007"` (ASCII string) | READ-ONLY |
| 0x04 | Motor type/flags | `04 04 36 00 00` — [4, 54, 0, 0] | READ-ONLY |
| 0x05 | **Wheel circumference** | `66 08` → LE16 = **2150mm** (≈ 700x40c tire) | **WRITABLE** |
| 0x06 | **Motor speed limit** | `4a 01` → LE16 = **330 = 33.0 km/h ≈ 20.5 mph** | READ-ONLY |
| 0x07 | Calibration data 1 | 16 bytes: `dc fc fc fe fc ff f0 1f 00...` sLE16=[-804,-260,-4,8176,0,0,0,0] | **WRITABLE** |
| 0x08 | Calibration data 2 | 16 bytes: `dc fc fc fc ec 6f 80 01 00...` sLE16=[-804,-772,28652,384,0,0,0,0] | **WRITABLE** |
| 0x09 | Config values | `49 33 e7 d0` — LE16=[13129, 53479] | **WRITABLE** |
| 0x0A | Config 2 | `0b 00 2d 00` — LE16=[11, 45] | **WRITABLE** |
| 0x0B | Flag | `00` — 1 byte | **WRITABLE** |
| 0x0C | Flag | `00` — 1 byte | READ-ONLY |
| 0x0D | Odometer/counters | 28 bytes: LE32=[625, 0, 720, 0, 1142, 0, 11110, 0, ...] | READ-ONLY |
| 0x0E | Config 3 | `05 00 30 00` — LE16=[5, 48] | READ-ONLY |
| 0x0F | — | NAK 0x0A (not supported) | — |

### Drive Parameters (cmd 0x20) — All 28 Responding Sub-Commands

| Sub | Hex | Value Bytes | Decimal Values | Notes |
|-----|-----|-------------|---------------|-------|
| 0x00 | `00 23 4b 64 32` | 35, 75, 100, 50 | Speed params? |
| 0x01 | `01 0a 23 4b 64 32` | 10, 35, 75, 100, 50 | Extended speed? |
| 0x02 | `02 00` | 0 | Flag/mode |
| 0x03 | — | — | NAK bad param |
| 0x04 | `04 18 15` | 24, 21 | Speed values? |
| 0x05 | `05 00` | 0 | Flag |
| 0x06 | `06 00` | 0 | Flag |
| 0x07 | `07 00` | 0 | Flag |
| 0x08 | `08 01` | 1 | Flag |
| 0x09 | `09 64` | **100** | Percentage? assist level? |
| 0x0A | `0a 00 14 05` | 0, 20, 5 | Multi-value |
| 0x0B | `0b 00` | 0 | Flag |
| 0x0C | `0c 0a` | 10 | Config value |
| 0x0D | `0d 02` | 2 | Config value |
| 0x0E | `0e 00` | 0 | Flag |
| 0x0F | `0f 02` | 2 | Config value |
| 0x10 | `10 14 14 7d 05 05 32 14` | **20, 20, 125, 5, 5, 50, 20** | Multi-value config! |
| 0x11 | `11 01 01` | 1, 1 | Flags |
| 0x12 | `12 01` | 1 | Flag |
| 0x13 | `13 ff ff` | 255, 255 | Max/disabled |
| 0x14 | `14 61 00` | 97, 0 | Config |
| 0x15 | — | — | NAK bad param |
| 0x16 | `16 00` | 0 | Flag |
| 0x17 | `17 00` | 0 | **limpMode = 0** (off) |
| 0x18 | `18 01` | 1 | Flag |
| 0x19 | `19 00` | 0 | Flag |
| 0x1A | `1a 01` | 1 | Flag |
| 0x1B | `1b 00` | 0 | Flag |
| 0x1C | `1c 32 10 34` | **50, 16, 52** | Speed/config |
| 0x1D | `1d 00 00 00 00 00 00 00 00 00` | all zeros | Cleared/empty |

**Key observations:**
- Sub 0x23/0x28 (secondaryMaxSpeed) → NAK, NOT supported on this HMI firmware
- Sub 0x10 contains **20** (0x14) THREE times — **almost certainly max speed in mph**
- Sub 0x00/0x01 contain 35 (0x23) — possibly 35 km/h motor limit?
- Sub 0x04 contains 24, 21 — possibly alternate speed thresholds
- Sub 0x09 = 100 — max assist percentage
- Sub 0x1C contains 50, 16, 52 — speed/config values

### Write Capability Scan (cmd 0x21)

ALL drive parameters are writable EXCEPT 0x1B (read-only, NAK err=0x03).
Writing current values back (self-write test) succeeds for all 27 out of 28 sub-commands.

### Speed Limit Architecture Summary

Three layers of speed control identified:

1. **HMI Speed String** — `cmd 0x08 type 0x05`: "20mph" stored on TCDW2
   - **WRITABLE** via USB
   - Controls what the HMI displays and enforces
   
2. **Motor Firmware Limit** — `cmd 0x18 sub 0x06`: 330 = 33.0 km/h
   - **READ-ONLY** via USB (requires firmware bundle installation)
   - Hard limit in motor controller firmware
   
3. **Drive Parameters** — `cmd 0x21 sub 0x00-0x1D`: motor/assist config
   - **WRITABLE** via USB (27 of 28 params)
   - Sub 0x10 = [20, 20, 125, 5, 5, 50, 20] — speed/assist config
   - Sub 0x00/0x01 = [..., 35, 75, 100, 50] — motor config

**Modification strategy — Wheel Circumference Method**:

The motor calculates speed from hall sensor pulses × wheel circumference. By writing
a smaller circumference to motor info sub 0x05, the motor underestimates actual speed,
effectively raising the assist cutoff. This is the same principle used by hardware
speed dongles (SpeedBox, Badass Box, etc.) which intercept hall sensor signals.

Formula: `new_circ = original_circ × (motor_limit_kmh / target_actual_kmh)`

Example for 45 km/h (28 mph) actual cutoff:
- Original circumference: 2150mm
- Motor limit: 33.0 km/h
- New circumference: 2150 × (33/45) = **1576mm**
- Motor thinks 45 km/h actual = 33 km/h → assist continues

**Original values (SAVE BEFORE MODIFYING)**:
| Parameter | Original | Modified | Command |
|-----------|----------|----------|---------|
| Wheel circumference | 2150mm (0x0866) | 1576mm (0x0628) | `cmd 0x1D, data=[0x05, 0x28, 0x06]` |
| HMI speed string | "20mph" | "28mph" | `cmd 0x08 type 0x05` (erase first) |
| Drive param sub 0x10 | [20,20,125,5,5,50,20] | [28,28,125,5,5,50,28] | `cmd 0x21, sub 0x10` |
| Motor speed limit | 330 (33.0 km/h) | — | READ-ONLY (cmd 0x18 sub 0x06) |

**Tradeoff**: The HMI speedometer will also read low (shows ~73% of actual speed).
The odometer will also under-count distance by the same ratio.

**To restore**: Write original circumference 2150 (0x0866) back to motor sub 0x05.

### Additional Commands Found (Phase 5)

| Cmd | Data | Response |
|-----|------|----------|
| 0x19 | 0x00 | `00 01` |
| 0x1A | 0x00 | `00 00` |
| 0x1C | 0x00 | (empty, len=0) — device crashed after |

---

## Key IDA Addresses (Turbo Studio v2.18.609)

| Address | Function |
|---------|----------|
| 0x8C6440 | DaytonReader::processData (frame parser) |
| 0x8C5700 | DaytonWriter::writeCommand (frame builder) |
| 0x895A70 | DaytonChinaBeeperFlagWriter::writeChinaBeeperFlag |
| 0x895800 | sub_895800 (append byte to QArrayData) |
| 0x895790 | sub_895790 (append byte variant) |
| 0x897D80 | sub_897D80 (QMap lookup: name → length) |
| 0x898BB0 | DaytonDriveParamReader::sendCommand |
| 0x899B50 | DaytonDriveParamWriter::sendCommand |
| 0x89A180 | DaytonHmiActivationFlagWriter::handleMsg |
| 0x89A540 | DaytonHmiActivationFlagWriter::requestReadActivationFlag |
| 0x89A6C0 | DaytonHmiActivationFlagWriter::requestWriteActivationFlag |
| 0x89E5A0 | DaytonMotorSecondaryMaxSpeedDefaultWriter::sendCommand |
| 0x89EB80 | DaytonMotorSecondaryMaxSpeedDefaultReader::sendCommand |
| 0x89F210 | DaytonMotorSecondaryMaxSpeedLimitWriter::sendCommand |
| 0x89F850 | DaytonMotorSecondaryMaxSpeedLimitReader::sendCommand |
| 0x8FFC80 | DaytonHmiWriteInfoAction::handleMsg |
| 0x9009D0 | DaytonLimpModeSetter::requestWriteLimpMode |
| 0x909AE0 | DaytonHmiSpeedLimitWriter::requestWriteInfo |
| 0x911D50 | DaytonMotorLegacySpeedLimitReader::requestReadMotorSpeedLimit |
| 0x918F60 | DaytonHmiBikeActivationWriter::startEntryPoint |
| 0x7E4590 | sub_7E4590 (QMap lookup: name → struct with sub-cmd) |
| 0xBE0578 | Global: SecondaryMaxSpeedDefault sub-cmd = 0x28 |
| 0xBE0C1C | Global: SecondaryMaxSpeedLimit sub-cmd = 0x23 |
| 0xE603D0 | Global: DriveParam QMap pointer |
