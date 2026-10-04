# Motor Speed Settings Protocol

Reverse-engineered from Turbo Studio v2.18.609 (sbc-updater-tool.exe).

## Overview

The motor speed system has multiple layers of speed control:

1. **Speed class string** (HMI info type 0x05) — e.g., "25km/h", "32km/h", "45km/h"
2. **Motor speed limit** (drive param sub 0x06 legacy, sub 0x10 mph) — firmware-enforced limit
3. **Secondary max speed limit** (drive param sub 0x23) — secondary speed restriction
4. **Secondary max speed default** (drive param sub 0x28) — default for secondary speed
5. **Wheel circumference** (drive param sub 0x05) — used for speed calculation from hall sensor RPM

## Drive Param Sub-Commands for Speed

All use cmd 0x20 (read) / 0x21 (write):

| Sub-cmd | Hex | Description | Data | R/W |
|---|---|---|---|---|
| 0x05 | 0x05 | Wheel circumference | uint16 LE (mm) | R/W |
| 0x06 | 0x06 | Speed limit (legacy) | Speed data | R |
| 0x10 | 0x10 | Speed in mph | Speed data | R |
| 0x23 | 0x23 | Secondary max speed limit | 1 byte (km/h or raw) | R/W |
| 0x28 | 0x28 | Secondary max speed default | 1 byte | R/W |

## Secondary Max Speed Limit

### Read (cmd 0x20)
```
DLE STX [len] 0x20 0x23 [checksum] DLE ETX
```

### Write (cmd 0x21)
```
DLE STX [len] 0x21 0x23 [speed_value] [checksum] DLE ETX
```

The speed value is a single byte. The writer logs: `"Write Secondary Max Speed Limit <value>"`.

### DaytonMotorSecondaryMaxSpeedLimitReader
- Source: `daytonmotorsecondarymaxspeedlimitreader.cpp`
- Key function address: 0x0089F850

### DaytonMotorSecondaryMaxSpeedLimitWriter
- Source: `daytonmotorsecondarymaxspeedlimitwriter.cpp`
- Key function address: 0x0089F210
- Uses `setSecondaryMaxSpeedLimit(unsigned char)` to set the value before sending

## Secondary Max Speed Default

### Read (cmd 0x20)
```
DLE STX [len] 0x20 0x28 [checksum] DLE ETX
```

### Write (cmd 0x21)
```
DLE STX [len] 0x21 0x28 [speed_default] [checksum] DLE ETX
```

### DaytonMotorSecondaryMaxSpeedDefaultReader
- Source: `daytonmotorsecondarymaxspeeddefaultreader.cpp`
- Key function address: 0x0089EB80

### DaytonMotorSecondaryMaxSpeedDefaultWriter
- Source: `daytonmotorsecondarymaxspeeddefaultwriter.cpp`
- Key function address: 0x0089E5A0
- Uses `setSecondaryMaxSpeedDefault(unsigned char)` to set the value before sending

## Wheel Circumference Adjustment

### WheelCircumferenceAdjustmentValidator

A client-side validator class that checks whether the circumference value is valid:
- Has a `minWheelCircumference` setting
- Reacts to country changes (`onCountryChanged`)
- The actual write goes through `DaytonMotorWheelCircumferenceWriter`

This is the mechanism used for the speed unlock bypass — by reducing the circumference, the motor's hall sensor pulse rate translates to a lower reported speed, allowing assistance at higher actual speeds.

## Speed Test Mode

`DaytonSpeedTest` reads real-time speed data:
- Cmd 0x1B: reads uint16 speed value
- Polls at 100ms intervals
- Used during motor calibration and diagnostics
- Speed of 0 triggers re-poll; non-zero indicates the wheel is spinning

## Implementation Notes

- All secondary speed operations are **local, no auth needed**
- The secondary speed limit may be region-specific (different defaults per country)
- Writing secondary speed limit/default does NOT require the motor to be in a special mode
- The `WheelCircumferenceAdjustmentValidator` is client-side only — the motor will accept any circumference value
- Speed test requires the rear wheel to be free to spin
