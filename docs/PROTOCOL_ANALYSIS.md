# TurboConnect Protocol Analysis
## Specialized Turbo Vado (2025) — libturbo-core.so reverse engineering

### Transport Layer

| Transport | Details |
|-----------|---------|
| USB HID   | VID `0x1915` (Nordic Semi), PID `0x520C`, 64-byte reports, vendor usage page `0xFF00` |
| BLE GATT  | Custom service UUIDs: `TURBOHMI`, `GIGATRONIK` |

---

### Wire Packet Format (20 bytes fixed)

```
 0                   1
 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|  Param ID (BE) |    Payload (16 bytes)   | CRC-16 |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+

Bytes 0-1:   Parameter ID, big-endian uint16 (always cleartext)
Bytes 2-17:  Payload data (may be AES-CTR encrypted)
Bytes 18-19: CRC-16 CCITT (always cleartext, computed pre-encryption)
```

The parameter ID is byte-swapped with ARM `__rev16()` — host byte order → big-endian on the wire.

---

### Protocol Version Dispatch

`makeProtocol()` at `0x2e5ac0` selects the session handler:

```
IdentificationData fields at this+104..114:
  this+113 = protocol version byte (protocolVersion)
  this+111 = sub-version
  this+114 = hasProtocolVersion flag

Switch on protocolVersion:
  4 → makeProtocolTCX4(subVersion, hmiHwVersion)
  3 → makeProtocolTCX3(subVersion, hmiHwVersion)
  2 → makeProtocolTCX2(subVersion, hmiHwVersion)
  <2 → bikeType check:
        bikeType 1-2 → makeProtocolTCU1Legacy()
        bikeType 3-12 → makeProtocolTCU1()
        bikeType >12 → nullptr (unsupported)
```

---

### Session Layer: Pack (Encode Outgoing)

`ProtocolSessionTCX2::pack()` at `0x19af1a8`:

1. **Copy** raw encoded packet bytes
2. **CRC**: `decorateCommandWithCRC16(packet, 20)` — pads data to 18 bytes, calculates CRC-16 CCITT, appends 2-byte CRC → 20 bytes total
3. **Encryption check**:
   - `this+48` (hasEncryption) must be non-zero
   - `this+80` (encryptionEnabled) must be non-zero
4. **Encryptability check** (`isEncryptablePacket`):
   - First byte must NOT be `0x0A` (identification parameters travel in cleartext)
   - Must NOT match pattern `0xF8 0xFF` at bytes 0-1 (firmware update frames)
5. **Encrypt**: `encryptPacket(key @ this+24, iv @ this+56, packet)`:
   - Splits 20-byte packet into: 2-byte paramID | 16-byte payload | 2-byte tail
   - Encrypts only the 16-byte middle portion via AES-128-CTR
   - Reassembles: paramID (clear) + ciphertext (16 bytes) + tail/CRC (clear)

### Session Layer: Unpack (Decode Incoming)

`ProtocolSessionTCX2::unpack()` at `0x19ad544`:

1. **Copy** received 20-byte packet
2. **Decrypt** (same criteria as encrypt check):
   - `decryptPacket(key, iv, packet)` — same split, AES-CTR on middle 16 bytes
3. **CRC verify**: `undecorateCommandWithCRC16(packet, 0x14)` — verify and strip CRC
4. Check for multi-packet, NAK, and ACK conditions
5. Pass to `CommonProtocol::decode()` for parameter extraction

---

### Encryption Details

**Algorithm**: AES-128-CTR (Counter mode)

```c
// encryptByteVector() at 0x258410:
AES_init_ctx_iv(ctx, key, iv);     // Initialize AES context with key + IV
memcpy(output, plaintext, len);     // Copy plaintext
AES_CTR_xcrypt_buffer(ctx, output, len);  // XOR with keystream in-place

// decryptByteVector uses the same AES_CTR_xcrypt_buffer (CTR is symmetric)
```

**Key Material**: Stored in `BTEncryptionInfo`:
- Key vector at `ProtocolSession+24`
- IV vector at `ProtocolSession+56`

**Key Exchange** (`parseEncryptionKey()` at `0x24c320`):

```
Input: base64 string at IdentificationSequence+704 (must be exactly 64 chars)
       password/passphrase at IdentificationSequence+16

1. base64_decode(identSeq+704) → raw_bytes
2. Split raw_bytes:
     key_part = raw_bytes[0:16]        (first 16 bytes → AES key for decryption)
     iv_part  = raw_bytes[16:]         (remaining bytes → AES IV for decryption)
3. password = stringToByteVector(identSeq+16)
4. decrypted = decryptByteVector(password, key_part, iv_part)
5. hex_string = byteVectorToString(decrypted)
6. session_key = hexStringToByteVector(hex_string)  → final encryption key bytes
```

The bike sends an encrypted key blob during identification. The app decrypts it using a known password/passphrase to derive the session encryption key.

**Non-Encrypted Packets**:
- Parameter IDs starting with `0x0A` (identification/handshake)
- Pattern `0xF8 0xFF` (firmware update control)

---

### CRC-16 CCITT

**Algorithm**: Table-based CRC-16 CCITT
**Init**: `0xFFFF`
**Polynomial**: Standard CCITT (via 256-entry lookup table at `CRC_CCITT_TABLE`)

```c
// CRC16Calculator::calculateCRC16_CCITT() at 0x25a6ac:
uint16_t crc = 0xFFFF;
for each byte b in data:
    crc = CRC_CCITT_TABLE[b ^ (crc >> 8)] ^ (crc << 8);
return crc;
```

**decorateCommandWithCRC16** (`0x259ac4`):
- Takes packet and max size (20)
- Pads data with zeros to (maxSize - 2) = 18 bytes
- Computes CRC-16 over the 18 bytes
- Appends 2-byte CRC → 20 bytes total

---

### Parameter Encode/Decode

**Encode** (`CommonProtocol::encode` at `0x27fbc8`):
1. Look up `BikeParameter` enum in parameter tree at `this+40`
2. Get 16-bit parameter ID
3. Byte-swap with `__rev16()` → big-endian
4. Allocate 2-byte buffer with swapped ID as packet prefix

**Decode** (`CommonProtocol::decode` at `0x27e0bc`):
1. Read first 2 bytes from packet
2. Byte-swap with `__rev16()` → get parameter ID
3. Look up parameter ID in two maps:
   - Individual parameter map at `this+16`
   - Parameter group map at `this+64`
4. For grouped parameters, iterate through group members
5. Call `ParameterInfo::unpackValue()` to deserialize parameter data
6. Handle multi-packet sequences via `MultiPacketSequenceCommon::isMultiPacket()`

---

### Identification Handshake (TCX2/3/4)

**Object**: `IdentificationSequence` — 0x460 (1120) bytes

**State Machine** (`processStepTCX2` at `0x24cb0c`):

Used for all TCX2/TCX3/TCX4 bikes (2025 Turbo Vado = TCX4). The handshake is a sequential read of 7 parameters + sentinel, populated by `initFullSteps`:

| Step | Wire ID | Parameter | Data Type | Also Reads (Grouped) |
|------|---------|-----------|-----------|---------------------|
| 1 | 0x0131 (305) | SYSTEM_GET_NEW_VI (hidden) | byte vector | — |
| 2 | 0x013B (315) | HMI Protocol Version (hidden) | hex string (e.g. "0x13") | — |
| 3 | 0x0171 (369) | SYSTEM_STATE | uint8 (must be 1 or 3) | — |
| 4 | 0x000E (14) | BATTERY1_FIRMWARE | FirmwareVersion struct | BATTERY1_MODEL_NAME (19) |
| 5 | 0x0139 (313) | SYSTEM_HMI_HW_VERSION | string | SYSTEM_HMI_SW_VERSION (319) |
| 6 | 0x014E (334) | SYSTEM_MOTOR_TYPE | uint8 | SYSTEM_BATTERY1_TYPE (263), SYSTEM_BATTERY2_TYPE (264) |
| 7 | 0x0127 (295) | SYSTEM_EBIKE_SERIAL_NUMBER | string | — |
| 8 | -1 | Sentinel | — | — (identification complete) |

**Step 1 — VI Data (param 305)**: Receives vehicle identification blob. If encryption key material is available (base64 at offset+704), calls `parseEncryptionKey()` to derive session key. If bike type is already known, creates protocol handler immediately.

**Step 2 — Protocol Version (param 315)**: Parses hex string to determine protocol class: BYTE2 = 2 (TCX2), 3 (TCX3), or 4 (TCX4). Creates the appropriate protocol handler (e.g., `makeProtocolTCX4`). Stores protocol version, HMI SW component, and protocol class.

**Step 3 — System State (param 369)**: Must be 1 (ON) or 3 (READY). Other values → handshake failure.

**Steps 4-7**: Read bike metadata (firmware, hardware versions, motor/battery types, serial number). Steps 4, 5, and 6 expect grouped parameters in the same response.

**Encryption Setup**: Before each step, if encryption is not yet initialized and key material is available (64-char base64 blob at identSeq+704), `parseEncryptionKey()` is called:
1. base64_decode(blob) → raw bytes
2. key = raw[0:16], iv = raw[16:]
3. password = HMI serial number (identSeq+16)
4. decrypted = AES-CTR-decrypt(password, key, iv)
5. session_key = hexStringToByteVector(byteVectorToString(decrypted))

**Retry Mechanism**: Each step has a configurable max retry count. On failure to find expected parameter in response, the same parameter ID is returned for retry.

**Flow**:
1. `createIdentificationSequence()` — allocates 1120-byte object
2. `setIdentificationSequenceBikeInfo()` — sets bike type, serial, etc.
3. Loop: `nextStep(responseData)` → returns:
   - `done=false`: send returned packet bytes to bike, receive response, feed back via next call
   - `done=true, success`: handshake complete — extract IdentificationData
   - `done=true, failure`: handshake failed — get error reason
4. `nextStep` calls `processStep` → dispatches to `processStepTCX2` (for TCX2/3/4)
5. On success: encryption key set on session, protocol handler created
6. `makeProtocol()` creates the versioned protocol handler
7. `createBikeCore()` with the protocol for ongoing communication

**For TCU1 bikes**: Parameter 276 (SYSTEM_BIKE_TYPE) is prepended to the step queue before the standard steps.

---

### Key Addresses (libturbo-core.so)

| Address | Function |
|---------|----------|
| `0x1eac68` | JNI `createIdentificationSequence` |
| `0x1eb3ac` | JNI `nextStep` |
| `0x1eb97c` | JNI `readRequest` (→ `encodeReadRequest`) |
| `0x1ebfa8` | JNI `writeRequest` (→ `encodeWriteRequest`) |
| `0x1ecebc` | JNI `unpack` |
| `0x1ed59c` | JNI `pack` |
| `0x1f2c30` | `BikeCore::BikeCore` (constructor) |
| `0x1f74e8` | `BikeCore::pack` |
| `0x1f7240` | `BikeCore::unpack` |
| `0x1f7e00` | `BikeCore::encodeReadRequest` |
| `0x1f9170` | `BikeCore::encodeWriteRequest` |
| `0x24c320` | `IdentificationSequence::parseEncryptionKey` |
| `0x24c960` | `IdentificationSequence::processStep` |
| `0x24cb0c` | `IdentificationSequence::processStepTCX2` |
| `0x253ca8` | `IdentificationSequence::nextStep` |
| `0x258410` | `encryptByteVector` (AES-CTR core) |
| `0x258560` | `encryptPacket` |
| `0x258eb0` | `decryptPacket` |
| `0x259ac4` | `CRCHelper::decorateCommandWithCRC16` |
| `0x2596b0` | `CRCHelper::undecorateCommandWithCRC16` |
| `0x25a6ac` | `CRC16Calculator::calculateCRC16_CCITT` |
| `0x27e0bc` | `CommonProtocol::decode` |
| `0x27fbc8` | `CommonProtocol::encode` |
| `0x28b840` | `CommonProtocol::encodeReadRequest` |
| `0x2e5ac0` | `makeProtocol` |
| `0x19ac1e0` | `ProtocolSession::isEncryptablePacket` |
| `0x19af1a8` | `ProtocolSessionTCX2::pack` |
| `0x19ad544` | `ProtocolSessionTCX2::unpack` |

---

### BikeParameter → Wire ID Mapping (360 parameters)

The wire parameter ID is the big-endian uint16 in bytes 0-1 of each packet.
Extracted from `BikeParameter.java` constructor: `BikeParameter(name, ordinal, wireId)`.

**Notable parameters for identification handshake:**

| Wire ID | Name | Notes |
|---------|------|-------|
| 0x0107 (263) | SYSTEM_BATTERY1_TYPE | Read during handshake |
| 0x0108 (264) | SYSTEM_BATTERY2_TYPE | Read during handshake |
| 0x0139 (313) | SYSTEM_HMI_HW_VERSION | Read during handshake |
| 0x013F (319) | SYSTEM_HMI_SW_VERSION | Read during handshake |
| 0x014E (334) | SYSTEM_MOTOR_TYPE | Read during handshake |
| 0x0171 (369) | SYSTEM_STATE | Read during handshake |
| 0x0013 (19) | BATTERY1_MODEL_NAME | Read during handshake |
| 0x000E (14) | BATTERY1_FIRMWARE | Read during handshake |
| N/A | SYSTEM_GET_NEW_VI | Internal-only, not in Java enum |

**Key system parameters:**

| Wire ID | Name |
|---------|------|
| 0x0114 (276) | SYSTEM_BIKE_TYPE |
| 0x0127 (295) | SYSTEM_EBIKE_SERIAL_NUMBER |
| 0x0160 (352) | SYSTEM_REAL_TIME_RIDE_DATA |
| 0x0121 (289) | SYSTEM_DFU_DATA |
| 0x0122 (290) | SYSTEM_DFU_DATA_ACK |
| 0x0123 (291) | SYSTEM_DFU_STATE |
| 0x014F (335) | SYSTEM_NAK_RESPONSE |
| 0x0115 (277) | SYSTEM_CAN_AUTH_READ_KEY |
| 0x0118 (280) | SYSTEM_CAN_AUTH_WRITE_KEY |

**Key motor/battery parameters:**

| Wire ID | Name |
|---------|------|
| 0x001A (26) | BATTERY1_STATE_OF_CHARGE |
| 0x001B (27) | BATTERY1_TEMPERATURE |
| 0x0095 (149) | MOTOR_BIKE_SPEED |
| 0x00BB (187) | MOTOR_POWER |
| 0x00C0 (192) | MOTOR_RIDER_INPUT_POWER |
| 0x00C5 (197) | MOTOR_TEMPERATURE |
| 0x00B7 (183) | MOTOR_ODOMETER |

Full mapping (356 parameters with gaps): see `BikeParameter.java` — wire ID = 3rd constructor arg.

---

### Non-Encrypted Parameter ID Ranges

From `isEncryptablePacket`: any packet whose first byte is `0x0A` is NOT encrypted.
This means parameters with wire IDs `0x0A00–0x0AFF` travel in cleartext.

From the mapping, `BATTERY1_ERROR_CODES_2` has wire ID 10 (0x000A) — its high byte is 0x00 not 0x0A, so it IS encrypted. The 0x0A check is on the first wire byte, meaning parameters with wire IDs in the range `0x0A00–0x0AFF` would be unencrypted. No standard BikeParameter falls in this range, suggesting `0x0A` is a special identification command prefix used only during the handshake.

Additionally, the pattern `0xF8 0xFF` (wire ID 0xF8FF) is also sent unencrypted — likely firmware update control.

---

### USB HID Transport

The bike presents as USB HID: VID `0x1915` (Nordic Semiconductor), PID `0x520C`, 64-byte reports, vendor usage page `0xFF00`.

The native protocol library is transport-agnostic — it produces/consumes 20-byte packets. The Android app sends these directly over BLE GATT characteristics (20 bytes = BLE default ATT payload). For USB HID, the 20-byte protocol packet must be embedded in the 64-byte HID report, with framing determined by the Nordic nRF chip's HID descriptor.

**To determine USB framing**: Read the HID report descriptor from the device (e.g., via `hidapi` or the kernel HID subsystem). The descriptor will specify the report format, field sizes, and any report ID byte.

### Remaining Work

- [x] ~~Dump the CRC-16 CCITT lookup table~~ (done — standard CCITT table, polynomial 0x1021)
- [x] ~~Trace the exact identification step sequence~~ (done — 7-step handshake fully mapped)
- [x] ~~Identify the password/passphrase at IdentificationSequence+16~~ (HMI serial number)
- [ ] Read USB HID report descriptor to determine 64-byte report framing
- [ ] Decompile `ParameterInfo::unpackValue` to understand per-parameter data types/sizes
- [ ] Analyze `MultiPacketReadSequence` / `MultiPacketWriteSequence` for large data transfers
- [ ] Capture actual USB HID traffic to validate the packet format
- [ ] Identify NAK response codes (param 335 = SYSTEM_NAK_RESPONSE)
- [ ] Determine how parameter values are serialized within the 16-byte payload
- [ ] Trace where the base64 encryption key blob originates (BLE scan data? bike advertisement?)
