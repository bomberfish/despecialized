# Battery Management Protocol

Reverse-engineered from Turbo Studio v2.18.609 (sbc-updater-tool.exe).
Nine Dayton battery classes handle scanning, reading settings, writing settings,
charge limits, state detection, CAN-based client reads, and BMS shutdown.

## Command IDs

All battery operations use two Dayton command IDs:

| Index | Cmd ID | Target |
|-------|--------|--------|
| 0 | `0x19` (25) | Main battery |
| 1 | `0x1A` (26) | Extender / secondary battery |

The battery index (`this[35]` in SettingsReader, `this[33]` in Scanner) selects which
cmd ID to use via a lookup table at multiple addresses (0xBF2270, 0xBF26B4, 0xBF34C0,
0xBFCC24) — all identical: `[0x19, 0x1A]`.

## Sub-Commands

Each battery command carries a one-byte sub-command that selects the data field.
The sub-command is appended to the Dayton message payload after the cmd ID byte.

### Read Sub-Commands (from DaytonBatterySettingsReader::handleMsg at 0x8E5D60)

| Sub | Field | Parse | Notes |
|-----|-------|-------|-------|
| 0x00 | Battery Type | 1 byte | Type identifier |
| 0x01 | Battery Firmware | 3 bytes | `[major].[minor].[patch]` at offsets [2],[1],[+4] |
| 0x02 | Battery Hardware | 2 bytes | Formatted as hex `"%1.%2"` (byte[2].byte[1]) |
| 0x03 | Battery Serial Number | 30 bytes | UTF-8 string |
| 0x04 | Battery Cycle Count | 2 bytes | Little-endian uint16 |
| 0x05 | Battery SOH | 1 byte | State of Health, 0–100% |
| 0x06 | Battery SOC | 1 byte | State of Charge, 0–100% |
| 0x07 | Battery Model | 4 bytes | UTF-8 model string (e.g. "PLT2") |
| 0x0C | Battery Max SOC | 1 byte | Max SOC limit (compared to 100 / 0x64) |
| 0x0D | Battery Full Capacity | 2 bytes | Little-endian uint16, capacity in unknown units |

### Default Read Queue

The SettingsReader `startEntryPoint` (0x8E6A20) builds a sub-command queue:

**Always queued:** `[0, 1, 2, 3, 4, 5, 6, 7]`

**Conditionally added:**
- `0x0C` (Max SOC) — added unless firmware version contains "A.2.0" AND feature flag 33 is disabled
- `0x0D` (Full Capacity) — added when feature flag 51 is enabled

### Write Sub-Command (Charge Limit)

| Sub | Field | Payload | Notes |
|-----|-------|---------|-------|
| 0x0C | Battery Max SOC | 1 byte | Value from `this[128]`, range 1–100 |

## Classes

### DaytonBatteryScanner (0x8EB590)
**Purpose:** Detect battery presence by reading firmware version then model.

**Protocol flow:**
1. `startEntryPoint` logs "Battery index: N" and "Start scan for: [device]"
2. Sends `requestBatteryInfo(BatteryInfo)` which builds a Dayton message:
   - Cmd = `byte_BF34C0[batteryIndex]` (0x19 or 0x1A)
   - Sub-command = the BatteryInfo enum value
3. `handleMsg` processes response by sub-command:
   - **Sub 0 (firmware):** Reads 3-byte firmware version `[major.minor.patch]` at byte offsets [2],[1],[3].
     If all zeros → "Failed to read battery firmware" → failure.
   - **Sub 6 (model):** Reads 4-byte UTF-8 model string. If empty string for main battery (index 0) → 
     error "general_battery_not_detected". Validates manufacturer via `sub_8EA7D0`.
     Manufacturer return value: 1 = valid (Specialized?), 2 = triggers extended info getter, 0 = "Invalid battery manufacturer".
4. If manufacturer type == 2, calls `sub_8F1950` for extended battery info (e.g. CAN-based batteries).
5. `onSpecificInfoGetterFinished` (0x8EB150) handles the callback when device-specific info reading completes.

### DaytonBatterySettingsReader (0x8E6A20)
**Purpose:** Read all battery settings fields sequentially.

**Protocol flow:**
1. `startEntryPoint` builds sub-command queue `[0,1,2,3,4,5,6,7]` + optional `[12,13]`
2. `requestReadNextBatteryInfo` (0x8E6770) dequeues next sub-command, sends Dayton message:
   - Cmd = `byte_BF2270[batteryIndex]` (0x19 or 0x1A)  
   - Payload = sub-command byte
3. `handleMsg` (0x8E5D60) parses response based on sub-command (see table above)
4. Each parsed value is stored via QVariant into different global storage locations,
   selected by `this[35]` (battery index) — main battery stores differ from extender battery stores.
5. Repeats until queue is empty → signals completion.

**Main vs extender storage:** The flag at `this[35]` selects which set of QVariant
globals to write. Index 0 (main) and index 1 (extender) have separate storage addresses
for each field.

### DaytonBatterySettingsWriter (0x8E7180)
**Purpose:** Write battery settings back. Delegates to a device-specific info getter.

`startEntryPoint` simply calls `sub_8D95B0(this[29])` which is a generic "device specific
info getter" pattern — the actual write payload is configured externally.

### DaytonBatteryExtendedSettingsReader (0x8EA370)
**Purpose:** Read extended battery information not covered by the standard settings.

**Protocol flow:**
1. `startEntryPoint` logs battery index, calls `sub_8E9640` (setup), then queues sub-command `[1]`
2. `requestReadNextExtendedBatteryInfo` (0x8EA110) dequeues and dispatches:
   - Sub 1 → calls device-specific info getter (`sub_8D95B0`)
   - Any other → "info not valid" error
3. Completes when queue is empty.

### DaytonBatteryStateDetector (0x8E7E30)
**Purpose:** Detect battery charging state by reading SOC from main and/or extender battery.

**Protocol flow:**
1. `startEntryPoint` initializes: clears charging flag (`this[128]`), resets SOC values (`this[132]`, `this[136]`)
2. Conditionally queues sub-commands based on which batteries exist:
   - Sub 1 → charging status check (feature flag 54)
   - Sub 2 → main battery SOC (if main battery has `hasSecondary` flag at device offset 11)
   - Sub 3 → extender battery SOC (if extender battery exists at device offset 12)
3. `requestReadNextBatteryInfo` (0x8E7B90) dispatches by sub-command:
   - **Sub 1:** Connects to `onRequestBatteryChargingStatusFinished` signal, triggers check with cmd type 256
   - **Sub 2:** Calls `readBatterySOC(0)` → sends cmd 0x19 with sub-command 6 (SOC)
   - **Sub 3:** Calls `readBatterySOC(1)` → sends cmd 0x1A with sub-command 6 (SOC)
4. `handleMsg` (0x8E7670) receives SOC response:
   - Cmd 25 (0x19) → stores 1-byte SOC at `this[33]` ("Main battery SOC")
   - Cmd 26 (0x1A) → stores 1-byte SOC at `this[34]` ("Secondary battery SOC")
5. When all done, `computeBatteryChargingStatus` (0x8E7330) determines charging state:
   - Checks device feature offset 11 (`hasSecondary`) for charging threshold logic
   - Compares SOC values against thresholds from helper functions (`sub_7EB8F0`, `sub_808520`)
   - Produces a QMap with keys for "isCharging" (bool) and charging status
   - Also checks `this[128]` byte as a separate state flag

**readBatterySOC (0x8E7A00):**
- Takes battery index (0 or 1)
- Cmd = `byte_BF26B4[index]` → 0x19 or 0x1A
- Sub-command = 6 (SOC)

### DaytonBatteryChargeLimitWriter (0x8E8680)
**Purpose:** Set the battery charge limit (max SOC percentage).

**Protocol flow:**
1. `startEntryPoint` checks `this[128]` (charge limit value) is non-zero, validates support via `sub_8E8270`
2. `requestWriteBatteryChargeLimit` (0x8E8400) sends the write command:
   - Builds Dayton message with sub-command `0x0C` (12 = Max SOC)
   - Payload = 1 byte charge limit value from `this[128]`
   - The message length field is set to 2 (sub-command byte + value byte)
3. `handleMsg` (0x8E8090) processes response:
   - Error word != 0 → "general_protocol_error"
   - Success → logs "Battery charge limit was set: N"
   - Compares value to 100 (0x64): if limit != 100, sets a "charge limit active" flag

**Accepted values:** 1–100 (percentage). Value of 100 means "no limit" (full charge).

### DaytonBMSShutdownWriter (0x8EC0B0)
**Purpose:** Send a BMS (Battery Management System) shutdown command via CAN bus.

**Protocol flow:**
1. `startEntryPoint`:
   - Reads battery model from device info store (key at `dword_E792B8`)
   - If model string is empty → "No need to send BMS shutdown command" → success
   - Looks up supported battery models in a QMap (key at `dword_E79198`)
   - Validates battery model is in the supported list AND feature flag 36 is enabled
   - If not supported → "BMS command not supported" → success (skipped)
   - Validates CAN ID via `sub_8EBA40` — if invalid → "Invalid CAN id" → failure
   - On success, builds a 2-byte CAN payload: `[0x01, 0x01]`
2. `sendCANMsg` (0x8EBE20):
   - Builds a CAN-framed Dayton message:
     - Cmd = `0x30` (48) — CAN passthrough command
     - Appends CAN ID bytes: `[this[149], this[148], this[150], this[148]]`
     - Appends CAN data length byte
     - Appends CAN payload data
     - Total message length = CAN data length + 5
   - Sends via device action's write interface
3. `handleMsg` (0x8EB870) processes response:
   - Validates response length >= 4
   - Sleeps after command to allow BMS to shutdown:
     - **PLT2 batteries:** 15 seconds (checks `this[31]` flag AND model string == "PLT2")
     - **Other batteries:** 6 seconds
   - Signals completion

**CAN Message format:**
```
[0x30] [CAN_ID_byte1] [CAN_ID_byte0] [CAN_ID_byte2] [CAN_ID_byte0] [data_len] [data...]
```

### DaytonBatteryClientReader (0x8E9E00)
**Purpose:** Read battery client information via CAN bus messages.

**Protocol flow:**
1. `startEntryPoint` logs "Read Battery N Client Entry Point"
2. Clears request list, calls `sub_7FFB50` (setup), then delegates to device-specific info getter
3. Iterates through a list of battery requests (BatteryRequest objects at `this[35]`)
4. `requestNextClientInfo` (0x8E9520) advances pointer to next request and calls `sendCANMsg`
5. `sendCANMsg` (0x8E9B00) sends CAN message:
   - Cmd = `0x30` (48) — same CAN passthrough as BMS shutdown
   - CAN ID bytes from `[this[149], this[148], this[150], this[148]]`
   - Appends CAN data length and request-specific payload
6. `handleMsg` (0x8E8930) processes response:
   - Requires response length >= 4
   - Extracts a sub-ID byte from response data offset
   - Calls `insertBatteryInfo` (0x8E8B00) to store the data
   - Calls `requestNextClientInfo` to continue iteration
7. When request list is exhausted → signals completion

### DaytonBatteryModelReader (0x90A510)
**Purpose:** Read just the battery model string.

**Protocol flow:**
1. `startEntryPoint` (0x90A510) triggers `readBatteryModel`
2. `readBatteryModel` (0x90A380) sends:
   - Cmd = `byte_BFCC24[batteryIndex]` → 0x19 or 0x1A
   - Sub-command = 7 (model)
3. `handleMsg` (0x90A0E0) processes response:
   - Expects response length == 5 (1 sub-cmd + 4 model bytes)
   - Reads 4-byte UTF-8 model string from offset 1
   - Stores in QMap with key at `dword_E88680`

## CAN Passthrough (Cmd 0x30)

Several battery classes use cmd `0x30` for CAN bus communication through the HMI.
This allows the host software to send CAN frames to the battery's BMS controller.

**Message structure:**
```
Dayton frame:
  Cmd: 0x30
  Payload:
    [CAN_ID_high] [CAN_ID_low] [CAN_ID_ext1] [CAN_ID_ext2]
    [data_length]
    [data_bytes...]
  Total length: data_length + 5
```

**Classes using CAN passthrough:**
- `DaytonBMSShutdownWriter` — sends `[0x01, 0x01]` to shutdown BMS
- `DaytonBatteryClientReader` — reads BMS info via CAN requests

## Summary for Despecialized Implementation

### What can be read (via USB/Dayton protocol)
- Battery type, firmware version, hardware version, serial number
- Cycle count, SOH (State of Health), SOC (State of Charge)
- Battery model (4-char string like "PLT2")
- Max SOC (charge limit), full capacity
- Charging state detection (main + extender)
- CAN-based battery client info (extended data)

### What can be written
- **Charge limit** (sub 0x0C): 1 byte, range 1–100%
  - 100 = no limit (full charge)
  - Any value < 100 = charge limit active
- **BMS shutdown**: CAN command `[0x01, 0x01]` via cmd 0x30
  - Requires feature flag 36 and battery model in supported list
  - 6s delay after command (15s for PLT2 batteries)

### Implementation notes
1. Always use cmd 0x19 for main battery, 0x1A for extender
2. Read sub-commands sequentially (queue pattern) — the device expects one at a time
3. Battery scanner should read firmware version (sub 0) first, then model (sub 6)
4. If firmware version is all zeros → battery not present
5. If model is empty for main battery → "general_battery_not_detected" error
6. Charge limit of 100 means "disabled" — present it as "No limit" in UI
7. BMS shutdown is a destructive operation — requires confirmation
8. CAN passthrough (cmd 0x30) is needed only for advanced BMS operations
