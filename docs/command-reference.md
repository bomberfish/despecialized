# Dayton Protocol Command Reference

Complete command byte reference compiled from reverse engineering of Turbo Studio v2.18.609.
All commands use DLE STX framing over 64-byte HID reports.

## Command Byte Table

| Cmd (hex) | Cmd (dec) | Direction | Description | Auth |
|-----------|-----------|-----------|-------------|------|
| `0x01` | 1 | Read | HMI info (sub-commands for model, serial, FW, etc.) | None |
| `0x08` | 8 | Write | HMI write (erase + write info fields) | None |
| `0x09` | 9 | Write | Timestamp (4-byte Unix epoch LE) | None |
| `0x0B` | 11 | Write | Timezone (3 bytes: offset, 0, DST) | Feature 14 |
| `0x10` | 16 | Read | Event log request | None |
| `0x11` | 17 | Write | Event log ACK | None |
| `0x12` | 18 | Write | Error log erase (4-byte magic `0x9312804B`) | None |
| `0x18` | 24 | Read | Torque sensor scan | None |
| `0x19` | 25 | Read | Main battery (sub-commands for type, FW, SN, etc.) | None |
| `0x1A` | 26 | Read | Extender battery (same sub-commands as 0x19) | None |
| `0x1B` | 27 | Read | Speed test (reads uint16 speed) | None |
| `0x1D` | 29 | Write | Error masks (component-specific) | Feature-gated |
| `0x1F` | 31 | Write | Error masks (component-specific) | Feature-gated |
| `0x20` | 32 | Read | Drive param read (extensive sub-commands) | None |
| `0x21` | 33 | Write | Drive param write (extensive sub-commands) | None |
| `0x22` | 34 | Write | Motor calibration (sub: 1=start, 2=status, 3=stop) | None |
| `0x23` | 35 | Read | Radar scanner | None |
| `0x24` | 36 | Write | Error masks (component-specific) | Feature-gated |
| `0x25` | 37 | Read | Enviolo hub settings | None |
| `0x26` | 38 | Write | Error masks (component-specific) | Feature-gated |
| `0x29` | 41 | Read | Remote control settings | None |
| `0x2B` | 43 | Read | Smart Junction Box (SJB) settings | None |
| `0x30` | 48 | Read/Write | CAN passthrough (used by BMS shutdown, battery client) | Feature 36 |
| `0x31` | 49 | Read | Frame lock status | Key exchange? |
| `0x32` | 50 | Write | Frame lock write | Key exchange? |
| `0x39` | 57 | Read | Battery lock status | Key exchange? |
| `0x3A` | 58 | Write | Battery lock write | Key exchange? |

## Drive Param Sub-Commands (cmd 0x20 read / 0x21 write)

| Sub (hex) | Sub (dec) | Description | Data |
|-----------|-----------|-------------|------|
| `0x00`–`0x07` | 0–7 | Tune parameters (Support, PeakPower, ShuttleMode, etc.) | Varies |
| `0x05` | 5 | Wheel circumference | uint16 mm |
| `0x06` | 6 | Speed limit (legacy) | Speed data |
| `0x0F` | 15 | Current drive mode | 1 byte DriveMode enum |
| `0x10` | 16 | Speed in mph | Speed data |
| `0x17` | 23 | Limp mode status | 1 byte |

## HMI Info Types (cmd 0x08 write, cmd 0x01 read)

| Type (hex) | Type (dec) | Description | Max size |
|-----------|-----------|-------------|----------|
| `0x02` | 2 | Serial number | ~50 bytes |
| `0x03` | 3 | Model string | 50 bytes |
| `0x04` | 4 | Model year | ~4 bytes |
| `0x11` | 17 | China beeper flag | 1 byte |

## Battery Sub-Commands (cmd 0x19/0x1A)

| Sub (hex) | Description |
|-----------|-------------|
| `0x00` | Battery type |
| `0x01` | Firmware version |
| `0x02` | Hardware version |
| `0x03` | Serial number |
| `0x04` | Charge cycles |
| `0x05` | State of Health (SOH) |
| `0x06` | State of Charge (SOC) |
| `0x07` | Model |
| `0x0C` | Max SOC / charge limit (writable) |
| `0x0D` | Full capacity |

## Feature Flags (DaytonDeviceFeatures)

Feature flags gate certain operations. Known flags:
- **14**: Timezone auto-write support
- **23**: System status bitmask read
- **36**: CAN passthrough / BMS shutdown

Features are checked via `isFeatureSupported(flag_number)` before sending
commands that require them.

## Feasibility Summary for Despecialized

### Fully implementable (no auth)
- HMI info read/write (model, serial, year)
- Drive param read/write (speed, circumference, tune, drive mode, limp mode)
- Battery read (type, FW, SN, cycles, SOH, SOC, model, capacity)
- Battery charge limit write
- Event/error log read
- Error log erase
- Motor calibration
- Speed test
- Peripheral scanning (Enviolo, radar, SJB, remote, torque)
- Timestamp/timezone set
- China beeper flag
- Tune read/write (all 8 parameters)
- System status read

### Partially implementable (needs testing)
- Lock status read (may work without key exchange)
- BMS shutdown via CAN passthrough (needs feature 36)
- Activation flag read/write (basic command works, but activation flow may check server)

### Not implementable (requires server auth)
- Firmware updates (signed firmware images from Specialized servers)
- Lock key exchange (requires RSA key material)
- EOL key initialization (factory/dealer provisioning)
- Motor proxy operations (may require authenticated session)
