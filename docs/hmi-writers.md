# HMI Info Writers Protocol

Reverse-engineered from Turbo Studio v2.18.609 (sbc-updater-tool.exe).

## Overview

HMI info writers set various bike configuration values stored in the head unit. All writers use the same Dayton protocol pattern: **cmd 0x08** (write HMI info) with an info_type byte identifying the field, followed by the payload data. Some fields require an erase-before-write cycle via the `DaytonHmiWriteInfoAction` coordinator.

## Info Type Map

| Info Type | Hex | Writer Class | Field | Max Payload | Notes |
|---|---|---|---|---|---|
| 0x02 | 0x02 | DaytonHmiSerialNumberWriter | Serial number | 17 bytes | UTF-8 string, max 16 chars |
| 0x03 | 0x03 | DaytonHmiModelWriter | Model string | variable | UTF-8 string |
| 0x04 | 0x04 | DaytonHmiYearWriter | Model year | 5 bytes | UTF-8 string |
| 0x05 | 0x05 | DaytonHmiSpeedLimitWriter | Speed class | 9 bytes | UTF-8 string, max 8 chars |
| 0x07 | 0x07 | DaytonHmiBundleIdWriter | Bundle ID | variable | |
| 0x0B | 0x0B | DaytonHmiBikeDomainWriter | Bike domain | variable | |
| 0x0D | 0x0D | DaytonHmiActivationFlagWriter | Activation flag | 2 bytes | 1 byte info_type + 1 byte flag |
| 0x13 | 0x13 | DaytonHmiBaudRateWriter | CAN baud rate | 2 bytes | 1 byte literal 0x13 + 1 byte rate |
| 0x1D | 0x1D | DaytonHmiServiceActivityWriter | Service record | 10 bytes | See 01-service-activity.md |

## Write Command Frame

All HMI info writes use cmd 0x08:

```
DLE STX [len] 0x08 [info_type] [payload...] [checksum] DLE ETX
```

The sub-command byte in the DaytonMessage varies per writer:
- Most string writers: sub_cmd = payload_length (e.g., 9 for speed limit, 17 for serial)
- BaudRateWriter: sub_cmd = 2
- ActivationFlagWriter: sub_cmd = 2

## Erase-Before-Write Pattern

`DaytonHmiWriteInfoAction` coordinates erase+write for string-type fields (serial, model, year, speed limit, bundle ID, bike domain). The flow:

1. **Erase**: cmd=0x08, sub_cmd=5, payload=[info_type, 0x6B 0xAE 0x1F 0xE4] (magic bytes `0xE41FAE6B` LE)
2. Wait for ACK
3. **Write**: cmd=0x08, payload=[info_type, data...]

The 4-byte magic constant `0xE41FAE6B` is a safety guard to prevent accidental erasure.

## Read Command Frame

Reading HMI info uses cmd 0x01:

```
DLE STX [len] 0x01 0x20 [info_type] [checksum] DLE ETX
```

The 0x20 byte is a sub-command byte meaning "read HMI info of given type".

## Activation Flag Writer

Unlike string writers, the activation flag writer uses a read-compare-write flow:

1. Read current flag: cmd=0x01, payload=[0x0D]
2. Compare response byte at offset+1 with desired value
3. If different, write: cmd=0x08, payload=[0x0D, flag_value]
4. If already set, skip write and report success

The activation flag is a single byte (0 or 1). Its purpose appears to be marking the bike as "activated" — this is **separate from the server-side bike activation** (`DaytonHmiBikeActivationWriter`), which involves the `BikeActivationRecords` server manager.

## Baud Rate Writer

The baud rate writer also follows a read-then-write pattern:

1. Read: cmd=0x01, payload=[0x13]
2. Write: cmd=0x08, sub_cmd=2, payload=[0x13, baud_rate_byte]

The baud rate controls the CAN bus communication speed between the HMI and motor.

## Implementation Notes

- All writers share the same DLE STX framing — no encryption or auth needed
- String fields are padded with zeros to their max length
- The erase magic constant is a compile-time value, not dynamically generated
- The `DaytonHmiWriteInfoAction` base class handles retry logic and state machine transitions
- Activation requires the bike to be registered with Specialized's server first (server-side check)
- The activation flag itself is just a local write — the auth is in the workflow, not the protocol
