# Peripheral Scanners — Turbo Studio Protocol Research

Reverse-engineered from sbc-updater-tool.exe v2.18.609.
Each peripheral is discovered and read through the Dayton protocol via the TCDW2 head unit.

## Overview

| Peripheral         | Cmd Byte | Protocol Min | Scanner Class                      | Settings Reader Class                   |
|--------------------|----------|--------------|------------------------------------|-----------------------------------------|
| Enviolo CVT Hub    | 0x25     | 58           | DaytonEnvioloScanner               | DaytonEnvioloSettingsReader             |
| Radar (Varia)      | 0x23     | 27           | DaytonRadarScanner                 | DaytonRadarSettingsReader               |
| Smart Junction Box | 0x2B     | 59           | DaytonSmartJunctionBoxScanner      | DaytonSmartJunctionBoxSettingsReader    |
| Remote Control     | 0x29     | 56           | DaytonRemoteScanner                | DaytonRemoteSettingsReader              |
| Torque Sensor      | 0x18     | motor type¹  | DaytonTorqueSensorScanner          | DaytonTorqueSensorSettingsReader        |
| HMI CAN            | 0x01     | —            | DaytonHmiCanScanner                | DaytonHmiCanSettingsReader              |
| Fast Bike Detector | 0x20     | —            | DaytonFastBikeDetector             | —                                       |

¹ Torque sensor checks motor type (1 or 2), not protocol version.

All peripheral scanners follow the same pattern:
1. `startEntryPoint()` checks protocol version (or motor type)
2. `requestXxxInfo(enum sub)` builds a 2-byte message: [cmd, sub-command]
3. `handleMsg()` dispatches on the sub-command in byte 0 of the response payload

---

## Enviolo CVT Hub (cmd 0x25)

Source: `daytonenvioloscanner.cpp`, `daytonenviolosettingsreader.cpp`

### Scanner — DaytonEnvioloScanner
- **startEntryPoint**: requires protocol >= 58; requests sub-command 1
- **requestEnvioloInfo(enum)**: sends `[0x25, sub]`
- **handleMsg**: extracts firmware version
  - If protocol >= 64: major = byte[1], minor = 0, patch = 0
  - If protocol < 64: major = byte[5], minor = byte[6], patch = byte[7]

### Settings Reader — DaytonEnvioloSettingsReader
- **startEntryPoint**: requires protocol >= 58; requests sub-command 1
- **requestEnvioloInfo(enum)**: sends `[0x25, sub]` (same cmd, settings reader enum)
- **handleMsg**: extracts firmware version with same logic as scanner
  - If protocol >= 64: major = byte[1]
  - If protocol < 64: major = byte[5], minor = byte[6], patch = byte[7]
  - Success if any version field is non-zero

### Available Data
- Firmware version (3 fields)

---

## Radar — Garmin Varia (cmd 0x23)

Source: `daytonradarscanner.cpp`, `daytonradarsettingsreader.cpp`

### Scanner — DaytonRadarScanner
- **startEntryPoint**: requires protocol >= 27; initializes request list [1, 2]
  - If protocol >= 66: also sets up system data callback
- **requestRadarInfo(enum)**: sends `[0x23, sub]`
- **handleMsg** sub-commands:
  - **Sub 1** — Firmware version:
    - major = (byte[2] << 8) | byte[1]  (16-bit big-endian)
    - minor = (byte[4] << 8) | byte[3]  (16-bit big-endian)
    - patch = 0
    - Logs: "Radar Version: X.Y.0"
  - **Sub 2** — Component type:
    - type = byte[1] as hex uppercase string
    - Logs: "Component type: XX"

### Settings Reader — DaytonRadarSettingsReader
- **startEntryPoint**: protocol check same as scanner
- **requestRadarInfo(enum)**: sends `[0x23, sub]`
- **handleMsg** sub-commands:
  - **Sub 2** — Hardware version:
    - HW = byte[1] as integer
    - Logs: "Radar HW: X"
    - Then requests sub 3
  - **Sub 3** — Serial number:
    - SN = 9-byte UTF-8 string starting at byte[1]
    - Logs: "Radar SN: XXXXXXXXX"

### Available Data
- Firmware version (major.minor)
- Component type (hex)
- Hardware version
- Serial number (9-char string)

---

## Smart Junction Box — SJB (cmd 0x2B)

Source: `daytonsmartjunctionboxscanner.cpp`

### Scanner — DaytonSmartJunctionBoxScanner
- **startEntryPoint**: requires protocol >= 59; requests sub-command 1
  - If not supported: logs "Smart Junction Box not supported"
- **requestSmartJunctionBoxInfo(enum)**: sends `[0x2B, sub]`
- **handleMsg** sub-commands:
  - **Sub 1** — Firmware version:
    - minor = byte[1], major = 0, patch = 0
    - If version == 0: report failure
    - If version > 0: request sub 2
  - **Sub 2** — Component type:
    - type = remaining bytes after position 1 as UTF-8 string
    - Logs: "componentType: XXXX"

### Available Data
- Firmware version (minor only)
- Component type (string)

---

## Remote Control (cmd 0x29)

Source: `daytonremotescanner.cpp`, `daytonremotesettingsreader.cpp`

### Scanner — DaytonRemoteScanner
- **startEntryPoint**: requires protocol >= 56; initializes request list [1, 2], then requests sub 0 first
- **requestRemoteInfo(enum)**: sends `[0x29, sub]`
- **handleMsg** sub-commands:
  - **Sub 0** — Firmware version: same version struct as others (major.minor)
  - **Sub 1** — unknown (possibly reserved)
  - **Sub 2** — Component type: remaining bytes as UTF-8 string

### Settings Reader — DaytonRemoteSettingsReader
- **startEntryPoint**: initializes request queue, starts reading
- **requestRemoteInfo(enum)**: sends `[0x29, sub]`
- **handleMsg** sub-commands (switch on byte[0]):
  - **Sub 0** — Remote type:
    - type = byte[1]
    - If type == 2: adds sub 5 (battery voltage) to request queue
    - Logs: "Remote type: X"
  - **Sub 1** — Firmware version:
    - major = byte[1], minor = byte[2], patch = 0
    - Logs: "Remote firmware version: X.Y.0"
    - If major == 0: report failure (remote not detected)
  - **Sub 2** — Hardware version:
    - HW = remaining bytes as UTF-8 string
    - Logs: "Remote HW: XXXX"
  - **Sub 3** — Serial number:
    - SN = 32-bit integer at byte[1], converted to decimal string
    - Logs: "Remote SN: NNNNNN"
  - **Sub 4** — Date code:
    - date = remaining bytes as UTF-8 string, validated against regex
    - Logs: "Remote Date Code: YYYY-MM-DD"
  - **Sub 5** — Battery voltage:
    - voltage = int16 at byte[1]
    - Logs: "Remote Battery Voltage: NNNN"
    - Only requested if remote type == 2

### Available Data
- Remote type (byte)
- Firmware version (major.minor)
- Hardware version (string)
- Serial number (integer)
- Date code (string, regex-validated)
- Battery voltage (int16, conditional on type==2)

---

## Torque Sensor (cmd 0x18)

Source: `daytontorquesensorscanner.cpp`, `daytontorquesensorsettingsreader.cpp`

### Scanner — DaytonTorqueSensorScanner
- **startEntryPoint**: checks motor type (must be 1 or 2, not protocol version)
  - Connects to HMI HW version reader callback
  - Requests motor info sub 1
- **requestTorqueSensorInfo(enum)**: sends `[0x18, sub]`
- **handleMsg**:
  - Checks first byte == 0x0F (15) and response length == 6
  - Firmware version: major = byte[1], minor = byte[2], patch = byte[3]
  - Component type: bytes[4..5] formatted as 2-digit hex, uppercase (e.g. "3A2F")
  - Logs: "Torque Sensor firmware: X.Y.Z"

### Settings Reader — DaytonTorqueSensorSettingsReader
- **handleMsg** dispatches on first byte of response:
  - **If byte[0] == 0x18 (24)** → handleTorqueSensorResponse:
    - Dispatches on the sub-command byte:
    - **Sub 0x10 (16)**: Serial number = 32-bit integer at byte[1], decimal string
  - **If byte[0] == 0x1E (30)** → handleTorqueSensorAngleResponse:
    - Expects response length == 4
    - Angle = uint16 at offset 0 / 100.0 (degrees)
    - Torque = int16 at offset 2 / 100.0 (Nm, Newton-meters)
    - Logs: "Torque sensor angle: X.XX", "Torque sensor torque nm: Y.YY"

### Available Data
- Firmware version (major.minor.patch)
- Component type (hex string)
- Serial number (integer)
- Live torque sensor angle (degrees, /100)
- Live torque (Nm, /100)

---

## HMI CAN Scanner (cmd 0x01)

Source: `daytonhmicanscanner.cpp`

Uses the same command byte as regular HMI info (0x01) but reads the CAN-connected HMI's data.

### Scanner — DaytonHmiCanScanner
- **requestHmiCanInfo(enum)**: sends `[0x01, sub]`
- **handleMsg** sub-commands:
  - **Sub 0** — CAN firmware version:
    - major = byte[7], minor = byte[8], patch = 0
    - Expects response length == 9
    - If major == 0: report "general_hmi_can_not_detected"
    - Otherwise: request sub 1
    - Logs: "Hmi Can Version: X.Y.0"
  - **Sub 1** — Hardware version:
    - HW = 8-byte UTF-8 string starting at byte[1]
    - Expects response length == 9
    - Logs: "HMI HW: XXXXXXXX"

### Available Data
- CAN HMI firmware version (major.minor)
- CAN HMI hardware version (8-char string)

---

## Fast Bike Detector (cmd 0x20, sub 0x17)

Source: `daytonfastbikedetector.cpp`

Not a traditional scanner — detects whether the bike is in "fast" (speed-pedelec, 45 km/h) mode by reading the motor's limp mode status.

### DaytonFastBikeDetector
- **requestReadMotorLimpMode**: sends `[0x20, 0x17]`
- **handleMsg**:
  - Expects response length == 2
  - Limp mode status = byte[1]
  - Logs: "Limp mode status: XX" (hex)
  - Sets internal flag indicating detection completed

### Available Data
- Limp mode status (1 byte, likely boolean: 0=normal, nonzero=limp/restricted)

---

## Implementation Notes for Despecialized

### No Authentication Required
All peripheral scanners send plain Dayton protocol messages through the TCDW2. No encryption or server auth needed.

### Protocol Version Gating
Before scanning, always check the protocol version (read via cmd 0x01 sub 0x0E or the ProtocolVersionReader). Gate features:
- Enviolo: protocol >= 58
- Radar: protocol >= 27
- SJB: protocol >= 59
- Remote: protocol >= 56
- Torque Sensor: motor type check (1 or 2)
- HMI CAN: no minimum (uses cmd 0x01)

### Scan Order
Turbo Studio scans peripherals in this order:
1. HMI (already scanned during connection)
2. Motor (already scanned during connection)
3. Radar → Radar Settings
4. Remote → Remote Settings
5. SJB → SJB Settings
6. Torque Sensor → Torque Settings
7. Enviolo → Enviolo Settings
8. Fast Bike Detector (limp mode)

### Live Data: Torque Sensor Angle
The torque sensor angle/torque reading (cmd 0x1E response) provides real-time data. This could power a live torque display in Despecialized — similar to how some cycling computers show live torque.

### Message Format Reminder
All peripheral commands follow the same Dayton DLE STX framing:
```
DLE STX [cmd] [sub-command] [checksum] DLE ETX
```
Wrapped in 64-byte HID reports with length prefix.
