# Event Logs, Error Logs, Error Masks & System Status

Reverse-engineered from `sbc-updater-tool.exe` v2.18.609 (IDA instance `53a26f3b3ae2`).

---

## 1. Event Log Reader (`DaytonEventLogReader`)

**Source**: `turbo-studio/shared/src/bikemanager/daytoneventlogreader.cpp`

### Protocol

| Step | Command | Data | Description |
|------|---------|------|-------------|
| Request | `0x10` | (none) | Initiate event log read |
| ACK | `0x11` | (none) | Request next chunk |

### Multi-packet flow

1. Send cmd `0x10` with no payload
2. Device responds with data containing 16-byte records
3. For each response:
   - Parse records in 16-byte chunks: `floor(response_len / 16)` records
   - If first byte of a record == `0xFF` → end marker, stop reading
   - Otherwise append chunk to accumulation buffer
   - Send cmd `0x11` (ACK) to request more data
4. When `0xFF` marker found → signal completion

### NAK handling

- NAK error code `7` → treated as success (empty log, no data available)
- Any other NAK → treated as failure

### Key addresses

| Function | Address |
|----------|---------|
| `startEntryPoint` / `requestEventLog` | `0x00897B60` |
| `sendAck` / `handleMsg` | `0x008976E0` |
| `handleNak` | `0x008979A0` |

---

## 2. Event Log Decoder (`DaytonEventLogDecoder`)

**Source**: `turbo-studio/shared/src/bikemanager/daytoneventlogdecoder.cpp`

### Bike-type-based decoding

The decoder reads the bike type from a global map entry at `dword_E5F92C` and prepares a decoder specific to that bike model. Debug log: `"Prepare event logger decoder for bike type: <type>"`.

### Record format

Event log records are **16 bytes each**. Records are parsed by the decoder based on bike type. The first byte being `0xFF` marks end-of-log (not a valid record).

### Key addresses

| Function | Address |
|----------|---------|
| `prepareDecoder` | `0x00897420` |

---

## 3. Error Log Reader (`DaytonErrorLogReader`)

**Source**: `turbo-studio/shared/src/bikemanager/daytonerrorlogreader.cpp`

### Protocol

| Step | Command | Data | Description |
|------|---------|------|-------------|
| Request | `0x10` | (none) | Initiate error log read |
| ACK | `0x11` | 2 bytes (packet indices) | Acknowledge and request next packet |

### Multi-packet flow (differs from event logs!)

Error logs use **explicit packet counting** instead of `0xFF` end markers:

1. Send cmd `0x10` with no payload
2. Device responds with data:
   - Bytes 0–1 (uint16): **current packet index**
   - Bytes 2–3 (uint16): **total packet count**
   - Remaining bytes: error log data payload
3. Strip the 4-byte header, append payload to accumulation buffer
4. Debug log: `"Received packets: {index+1} / {total}"`
5. Send cmd `0x11` ACK with **2 data bytes** (the current packet index bytes)
6. Completion check: if `current_packet == total_packets - 1` → done

### Key addresses

| Function | Address |
|----------|---------|
| `startEntryPoint` / `requestErrorLog` | `0x008FD080` |
| `sendAck` / `handleMsg` | `0x008FCC20` |

---

## 4. Error Log Decoder (`DaytonErrorLogDecoder`)

**Source**: `turbo-studio/shared/src/bikemanager/daytonerrorlogdecoder.cpp`

### Error log versioning

The decoder determines an **error log version** (1 or 2) based on HMI type and firmware version:

| HMI Type | Condition | Version |
|----------|-----------|---------|
| Type at `dword_E81970` | HMI FW version >= 0x1B (27) | 2 |
| Type at `dword_E81970` | HMI FW version < 0x1B | 1 |
| Type at `dword_E81794` | HMI FW version >= 0x0E (14) | 2 |
| Type at `dword_E81794` | HMI FW version < 0x0E | 1 |
| All other types | — | 2 |

Debug log: `"Error log version: {ver} HMI Type: {hmiType} Bike type: {bikeType}"`

### Error decode model hierarchy (RTTI)

Base class: `EBikeErrorDecodeModel`

Per-component subclasses:
- `EBikeErrorDecodeMotor` — Motor errors
- `EBikeErrorDecodeHMI` — HMI errors
- `EBikeErrorDecodeBattery1_ASR` / `_DS` / `_HS` / `_PF` / `_SS` / `_WS` — Battery 1 by manufacturer
- `EBikeErrorDecodeBattery2_ASR` / `_DS` / `_HS` / `_PF` / `_SS` / `_WS` — Battery 2 by manufacturer
- `EBikeErrorDecodeGearShifter` — Gear shifter errors
- `EBikeErrorDecodeRadar` — Radar errors
- `EBikeErrorDecodeHmiBikeEvents` — HMI bike events

Battery manufacturer suffixes: ASR, DS, HS, PF, SS, WS (6 known manufacturers).

### Record structure

Error log records are parsed as structs with at minimum:
- **Byte 0–3**: Unix timestamp (uint32, seconds since epoch)
  - Validated: must be either ≤ `0x9675300` (~5 years = relative) or within `1514764800` ± `0x12CEA600` (2018–2024 range)
- **Byte 4+**: Component error data (varies by error log version 1 vs 2)
  - Version 1: 4 error mask fields (16-bit each)
  - Version 2: 8 error mask fields (16-bit each), plus additional fields
- Component-specific error codes at various offsets

### Key addresses

| Function | Address |
|----------|---------|
| `prepareDecoder` | `0x008FE2E0` |
| `startDecodeErrors` | `0x008FE540` |
| Record parser | `0x007E2290` |
| Record builder | `0x007E18B0` |

---

## 5. Error Log Eraser (`DaytonErrorLogEraser`)

**Source**: `turbo-studio/shared/src/bikemanager/daytonerrorlogeraser.cpp`

### Protocol

| Step | Command | Data | Description |
|------|---------|------|-------------|
| Erase | `0x12` | 4 bytes: `0x9312804B` | Erase error log with magic constant |

### Details

- Command byte: **0x12** (18 decimal)
- Payload: **4 bytes** — magic constant `0x9312804B` (little-endian)
- Response validation: data length field must be 0 (empty response = success)
- Non-zero response data length → `"Invalid response length for erase command!"`

### Key addresses

| Function | Address |
|----------|---------|
| `startEntryPoint` | `0x00896FA0` |
| `requestEraseErrorLog` | `0x00896C80` |
| `handleMsg` | `0x00896BA0` |

---

## 6. Error Masks Writer (`DaytonErrorMasksWriter`)

**Source**: `turbo-studio/shared/src/bikemanager/daytonerrormaskswriter.cpp`

### Overview

Error masks control which errors are logged vs. displayed. Each component has a **log mask** and a **display mask**. The writer sends masks sequentially, advancing to the next after each ACK.

### Feature gating

The writer checks device feature flags before including each mask type:

| Feature ID | Masks enabled |
|------------|--------------|
| 1 | Error masks supported at all |
| 17 | Extended battery mask format |
| 18 | Extended HMI bike events masks (indices 4–5) |
| 19 | Radar masks (indices 6–7) |
| 20 | Gear shifter status masks (indices 10–11) |
| 21 | Gear shifter error masks (indices 8–9) |
| 22 | Additional masks (indices 12–13) |
| 53 | Largest battery mask variant (18 bytes) |

### Mask write commands

| Index | Function | Cmd | Sub-cmd | Component | Type |
|-------|----------|-----|---------|-----------|------|
| 0 | `requestWriteMotorMask` | `0x1D` | 7 | Motor | log |
| 1 | `requestWriteMotorMask` | `0x1D` | 8 | Motor | display |
| 2 | `requestWriteBatteryMask` | `0x1F` | 8 | Battery | log |
| 3 | `requestWriteBatteryMask` | `0x1F` | 9 | Battery | display |
| 4 | `requestWriteHmiBikeEventsMask` | `0x21` | 19 | HMI bike events | log |
| 5 | `requestWriteHmiBikeEventsMask` | `0x21` | 20 | HMI bike events | display |
| 6 | `requestWriteExtendedHmiBikeEventsMask` | `0x21` | 41 | Extended HMI events | log |
| 7 | `requestWriteExtendedHmiBikeEventsMask` | `0x21` | 42 | Extended HMI events | display |
| 8 | `requestWriteRadarMask` | `0x24` | 4 | Radar | log |
| 9 | `requestWriteRadarMask` | `0x24` | 5 | Radar | display |
| 10 | `requestWriteGearShifterErrorMask` | `0x26` | 2 | Gear shifter error | log |
| 11 | `requestWriteGearShifterErrorMask` | `0x26` | 3 | Gear shifter error | display |
| 12 | `requestWriteGearShifterStatusMask` | `0x26` | 4 | Gear shifter status | log |
| 13 | `requestWriteGearShifterStatusMask` | `0x26` | 5 | Gear shifter status | display |

### Mask data format

Each mask write sends: `[sub_cmd_byte] + [mask_bytes...]`

| Component | Cmd | Payload size | Notes |
|-----------|-----|-------------|-------|
| Motor | `0x1D` | 17 bytes | 1 sub-cmd + 16 mask bytes |
| Battery | `0x1F` | varies | Feature 17 off: 10 bytes; Feature 17 on: 16 bytes; Feature 17+53: 18 bytes |
| HMI bike events | `0x21` | 3 bytes | 1 sub-cmd + 2 mask bytes |
| Extended HMI events | `0x21` | 5 bytes | 1 sub-cmd + 4 mask bytes |
| Radar | `0x24` | 2 bytes | 1 sub-cmd + 1 mask byte |
| Gear shifter error | `0x26` | 2 bytes | 1 sub-cmd + 1 mask byte |
| Gear shifter status | `0x26` | 2 bytes | 1 sub-cmd + 1 mask byte |

### Response handling

- Empty response (data length 0) → success, advance to next mask
- Non-empty response → `"general_protocol_error"`, abort

### Key addresses

| Function | Address |
|----------|---------|
| `startEntryPoint` | `0x0090C140` |
| `handleMsg` | `0x0090A770` |
| `requestWriteNextMask` | `0x0090BC20` |
| `requestWriteMotorMask` | `0x0090B910` |
| `requestWriteBatteryMask` | `0x0090A950` |
| `requestWriteHmiBikeEventsMask` | `0x0090B5F0` |
| `requestWriteExtendedHmiBikeEventsMask` | `0x0090ACB0` |
| `requestWriteRadarMask` | `0x0090BE30` |
| `requestWriteGearShifterErrorMask` | `0x0090AFD0` |
| `requestWriteGearShifterStatusMask` | `0x0090B2E0` |

---

## 7. System Status Reader (`DaytonSystemStatusReader`)

**Source**: `turbo-studio/shared/src/bikemanager/daytonsystemstatusreader.cpp`

### Overview

Polls the device for a system status bitmask. Uses the higher-level `DaytonRequest` system (not raw protocol commands) with **request type 9**.

### Feature gate

Requires **feature 23** to be supported.

### Protocol

1. Sends DaytonRequest type `9` 
2. Response: byte array interpreted as a **little-endian bitmask**
   - Each byte is OR'd into an accumulating integer: `status |= byte[i] << (i * 8)`
3. Debug log: `"System status bit mask: {binary_representation}"`
4. Checks: `(status & expected_mask) != 0`
   - If matching bits found → success
   - If not → retry after **100ms**, up to a configured max retry count
5. If max retries exceeded: log `"Flag not set: {RequestStatus}"` and abort

### RequestStatus enum

The reader uses a `RequestStatus` enum (at `dword_E3EA90`) to specify which status bits to wait for.

### Key addresses

| Function | Address |
|----------|---------|
| `start` | `0x008A9BA0` |
| `onDaytonRequestFinished` | `0x008A99E0` |
| Timer/request lambda | `0x008A9810` |

---

## 8. Command Summary

| Command | Hex | Name | Direction | Payload |
|---------|-----|------|-----------|---------|
| 0x10 | `10` | Read event/error log | → Device | none |
| 0x11 | `11` | ACK (request more) | → Device | none (event) / 2 bytes (error) |
| 0x12 | `12` | Erase error log | → Device | 4 bytes: `0x9312804B` |
| 0x1D | `1D` | Write motor error mask | → Device | sub-cmd + 16 mask bytes |
| 0x1F | `1F` | Write battery error mask | → Device | sub-cmd + 9–17 mask bytes |
| 0x21 | `21` | Write HMI bike events mask | → Device | sub-cmd + 2–4 mask bytes |
| 0x24 | `24` | Write radar error mask | → Device | sub-cmd + 1 mask byte |
| 0x26 | `26` | Write gear shifter mask | → Device | sub-cmd + 1 mask byte |

### Sub-command reference

| Cmd | Sub-cmd | Meaning |
|-----|---------|---------|
| 0x1D | 7 | Motor log mask |
| 0x1D | 8 | Motor display mask |
| 0x1F | 8 | Battery log mask |
| 0x1F | 9 | Battery display mask |
| 0x21 | 19 | HMI bike events log mask |
| 0x21 | 20 | HMI bike events display mask |
| 0x21 | 41 | Extended HMI events log mask |
| 0x21 | 42 | Extended HMI events display mask |
| 0x24 | 4 | Radar log mask |
| 0x24 | 5 | Radar display mask |
| 0x26 | 2 | Gear shifter error log mask |
| 0x26 | 3 | Gear shifter error display mask |
| 0x26 | 4 | Gear shifter status log mask |
| 0x26 | 5 | Gear shifter status display mask |

---

## 9. Implementation Notes for Despecialized

### Event log reading
- Use the same multi-packet flow as existing protocol: send `0x10`, loop with `0x11` ACKs until `0xFF` first byte
- 16-byte record parsing needed — exact field layout depends on bike type

### Error log reading
- Same cmd `0x10`/`0x11` but different packet framing: first 4 bytes are packet index (uint16) + total count (uint16)
- ACK includes 2 data bytes (the packet indices)
- Completion is index-based, not marker-based

### Error log erasing
- Single cmd `0x12` with magic constant `0x9312804B`
- Wait for empty ACK response

### Error masks
- Sequential write pattern — send each mask, wait for ACK, send next
- Feature flags determine which masks to write
- Battery mask size varies by device capabilities
- Each mask command is: `[cmd_byte] [sub_cmd_byte] [mask_data...]`

### System status
- Higher-level request (type 9), not a raw protocol command
- Polling pattern with 100ms intervals
- Response is a bitmask — specific bit meanings need further investigation
