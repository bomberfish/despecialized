# Service Activity Protocol

Reverse-engineered from Turbo Studio v2.18.609 (sbc-updater-tool.exe).

## Overview

Service Activity records track maintenance events on the bike — due dates, whether a service is active, and a numeric service ID. Turbo Studio reads and writes these via the HMI info channel (cmd 0x01 read / cmd 0x08 write) using **info type 0x1D (29)**.

## Classes

| Class | Address | Role |
|---|---|---|
| DaytonHmiServiceActivityReader | — | Reads service records |
| DaytonHmiServiceActivityWriter | 0x0089B990 (sendCommand) | Writes service records |
| DaytonHmiServiceActivityRequest | 0x0089C350 (requestRead), 0x0089C420 (requestWrite) | Request coordinator |

## Protocol Details

### Feature Gate

Service Activity requires **feature ID 39** to be supported by the device. The code checks `DaytonDeviceFeatures::isFeatureSupported(39)` before enabling service activity UI.

### Read (cmd 0x01, info_type 0x1D)

ServiceActivityReader::sendCommand builds a QByteArray starting with byte **0x20 (32)** then appends **0x1D (29)**. This is the standard HMI info read pattern: `[sub_cmd=0x20, info_type=0x1D]`.

The response payload is **10 bytes**:

| Offset | Size | Field | Type | Notes |
|---|---|---|---|---|
| 0 | 1 | (header?) | byte | Skipped in parsing (offset+1 starts data) |
| 1–4 | 4 | dueDate | uint32 LE | Unix timestamp or days-since-epoch |
| 5 | 1 | active | bool | Whether service activity is active |
| 6–9 | 4 | id | uint32 LE | Service activity identifier |

### Write (cmd 0x08, info_type 0x1D)

ServiceActivityWriter::sendCommand builds the write payload:

```
[info_type=0x1D] [dueDate: 4 bytes LE] [active: 1 byte] [id: 4 bytes LE]
```

Total payload: 1 + 4 + 1 + 4 = **10 bytes** (matching the read response size).

The writer logs: `"Write service activity info: dueDate: {dueDate} id: {id} active: {active}"`

### Request Flow

- `requestRead()` — calls `sendReadHmiInfoCommand(0x1D)` which sends cmd 0x01 with info_type 0x1D
- `requestWrite(dueDate, id, active)` — calls writer's sendCommand with the three fields

## Dayton Frame Structure

For a **read** request:
```
DLE STX [len] 0x01 0x20 0x1D [checksum] DLE ETX
```

For a **write** request:
```
DLE STX [len] 0x08 0x1D [dueDate LE32] [active u8] [id LE32] [checksum] DLE ETX
```

## Implementation Notes

- This uses the same HMI info channel as other info types (speed class, serial number, etc.)
- The read sub-command byte 0x20 matches the pattern seen in DaytonHmiSettingsReader
- No authentication or encryption required — pure DLE STX framing
- Feature 39 check is client-side only; the device may accept the command regardless
