# Motor Calibration & Extended Motor Write Protocol

Reverse-engineered from sbc-updater-tool.exe v2.18.609 (Turbo Studio) via IDA.
Covers five classes: DaytonMotorCalibration, DaytonMotorCalibrationSupported,
DaytonMotorGearRatioWriter, DaytonMotorParametersVersionWriter, DaytonMotorCrcWriter.

## Overview

These classes handle motor-level configuration over the Dayton USB protocol.
They fall into two protocol families:

- **Calibration** (cmd `0x22`): Start, poll, and stop motor calibration.
- **Extended motor write** (cmd `0x1D`): Write gear ratios, CRC checksums, and
  parameter versions. Read-side queries use cmd `0x18`.

All messages travel inside the standard DLE STX framed 64-byte HID reports.
The command byte sits at offset 0 of the DaytonMessage payload, followed by a
sub-command and zero or more data bytes.

## Classes Table

| Class | Source file | Key functions (VA) | Role |
|-------|------------|-------------------|------|
| DaytonMotorCalibration | daytonmotorcalibration.cpp | handleMsg `0x916150`, startEntryPoint `0x916CA0`, requestStartCalibration `0x916990`, requestCalibrationStatus `0x916800`, requestStopCalibration `0x916B10`, handleNak `0x9164C0` | Motor calibration procedure (start/poll/stop) |
| DaytonMotorCalibrationSupported | daytonmotorcalibrationsupported.cpp | handleMsg `0x916DC0`, requestReadMotorCalibrationSupport `0x917030` | Check if motor supports calibration |
| DaytonMotorGearRatioWriter | daytonmotorgearratiowriter.cpp | startEntryPoint `0x9105A0`, requestWriteGearRatio `0x910200`, handleWriteGearRatioMsg `0x90FB50`, handleWriteEnableGearRatioMsg `0x90FC80`, motorSupportsGearRatio `0x90FFE0` | Write gear ratio values to motor |
| DaytonMotorParametersVersionWriter | daytonmotorparametersversionwriter.cpp | startEntryPoint `0x8A1190`, requestWriteMotorParametersVersion `0x8A0F40`, handleMsg `0x8A0D30` | Write motor parameters version byte |
| DaytonMotorCrcWriter | daytonmotorcrcwriter.cpp | startEntryPoint `0x8A04F0`, requestWriteCrc `0x8A0090`, handleMsg `0x89FF50`, getFilePath `0x89FCC0` | Write motor CRC checksum |

## DaytonMessage Structure

All classes construct a `DaytonMessage` struct before sending:

| Offset | Size | Field | Type | Notes |
|--------|------|-------|------|-------|
| 0 | 1 | cmd | uint8 | Dayton protocol command byte |
| 2 | 2 | length | uint16 | Expected payload byte count |
| 4 | 4 | data | QByteArray* | Payload (sub-command + data bytes) |

The `cmd` byte selects the protocol operation. The `data` QByteArray carries
the sub-command as its first byte, followed by any parameters.

## Command ID Summary

| Cmd byte | Hex | Direction | Description |
|----------|-----|-----------|-------------|
| 24 | `0x18` | Read | Read motor extended parameters |
| 29 | `0x1D` | Write | Write motor extended parameters |
| 34 | `0x22` | Write | Motor calibration |

---

## 1. DaytonMotorCalibration

### Protocol

All calibration messages use cmd `0x22` (34). The sub-command byte (payload[0])
selects the operation:

#### Outgoing Commands

| Sub-cmd | Hex | Payload len | Payload | Description |
|---------|-----|-------------|---------|-------------|
| 1 | `0x01` | 1 | `[0x01]` | Start motor calibration |
| 2 | `0x02` | 1 | `[0x02]` | Request calibration status |
| 3 | `0x03` | 1 | `[0x03]` | Stop calibration |

#### Response Handling (handleMsg)

The response `data` QByteArray's first byte is stripped (it echoes the sub-cmd),
then the handler switches on that byte:

| Response sub-cmd | Expected length | Payload layout | Handler |
|-----------------|----------------|----------------|---------|
| 1 (start ACK) | 1 | `[0x01]` (echo only) | handleCalibrationStartResponse |
| 2 (status) | 3 | `[0x02, status, error]` | handleCalibrationStatusResponse |
| 3 (stop ACK) | 1 | `[0x03]` (echo only) | handleCalibrationStopReponse |

#### Calibration Status Byte (payload offset 1)

| Value | Meaning |
|-------|---------|
| 0 | Idle |
| 1 | In progress |
| 2 | Completed |

#### Calibration Error Byte (payload offset 2)

| Value | Meaning |
|-------|---------|
| 0 | No error |
| 4 | Calibration NAK / timeout (sets internal state to `0xFE`) |
| other | Motor-specific error code (logged, causes failure) |

#### State Machine Flow

```
startEntryPoint()
  -> sets member bytes [+144]=1, [+145]=0, [+146]=0
  -> calls requestStartCalibration()

requestStartCalibration()
  -> sends cmd 0x22, sub 0x01
  -> on ACK (sub-cmd 1, length==1):
       calls requestCalibrationStatus()

requestCalibrationStatus()
  -> sends cmd 0x22, sub 0x02
  -> on response (sub-cmd 2, length==3):
       status=1 (in progress), error=0 -> starts 1000ms QTimer, re-polls
       status=2 (completed) -> callback(success)
       status!=1 or error!=0 -> calls requestStopCalibration()

requestStopCalibration()
  -> sends cmd 0x22, sub 0x03
  -> on ACK (sub-cmd 3, length==1):
       if internal status==2: callback(success)
       if stop was requested or error flagged: callback(fail)
       else: callback(fail)
```

#### NAK Handling

`handleNak(errorCode)` is called when the motor NAKs a calibration command.
Error code `4` sets the internal calibration status to `0xFE` (-2 signed).
All NAKs stop the timer and report failure via the completion callback.

### Implementation Notes

- The 1-second poll timer (`QTimer::start(1000)`) is used between status requests.
  On each tick, `requestCalibrationStatus()` is called again.
- The entry point initializes `this+144` = 1 (stop-not-requested), `this+145` = 0
  (calibration status), `this+146` = 0 (calibration error).
- `sub_8C53F0` is `HidReadWaitTimer::msgReceived()` -- validates the response
  matches the expected cmd/sub-cmd pair.

---

## 2. DaytonMotorCalibrationSupported

### Protocol

Uses cmd `0x18` (24 = read motor extended parameters) with sub-command `0x0C` (12).

#### Outgoing Command

| Cmd | Sub-cmd | Hex | Payload len | Payload | Description |
|-----|---------|-----|-------------|---------|-------------|
| `0x18` | `0x0C` | 24, 12 | 1 | `[0x0C]` | Read motor calibration support flag |

#### Response Handling

The response handler (`handleMsg`) first checks that `data[0] == 0x0C` to confirm
this is the calibration support response. Then:

| Response length | Payload layout | Interpretation |
|----------------|----------------|----------------|
| 2 | `[0x0C, supported]` | `supported == 1` means calibration is available |
| other | -- | Error: "Invalid response length read calibration support!" |

The `supported` byte is stored at `this+124` as a boolean (`== 1`).

#### Implementation Notes

- This class reads the support flag once; the result gates whether
  DaytonMotorCalibration is used at all.
- If `data[0] != 0x0C`, the handler logs "Unknown ACK received for motor
  additional info reader" and reports failure.

---

## 3. DaytonMotorGearRatioWriter

### Protocol

Uses cmd `0x1D` (29 = write motor extended parameters). Two sub-commands handle
gear ratio values and enabling:

#### Outgoing Commands

| Sub-cmd | Hex | Payload len | Payload layout | Description |
|---------|-----|-------------|----------------|-------------|
| 10 | `0x0A` | 5 | `[0x0A, ratio_low_lo, ratio_low_hi, ratio_high_lo, ratio_high_hi]` | Write gear ratio values |
| 11 | `0x0B` | TBD | `[0x0B, ...]` | Write enable gear ratio flag |

The gear ratio values are calculated from chainring and cassette sizes:

```
gear_ratio_low  = (uint16)(10 * chainring_size / cassette_low_size)
gear_ratio_high = (uint16)(10 * chainring_size / cassette_high_size)
```

Each ratio is sent as a little-endian uint16 (low byte first, high byte second).

#### Response Handling (handleWriteGearRatioMsg)

Uses a state machine at `this[33]` (offset 132):

| State | Trigger | Handler | On success |
|-------|---------|---------|------------|
| 0 | Gear ratio write ACK | Checks `response.length == 0` | callback(success) |
| 1 | Enable gear ratio write ACK | `handleWriteEnableGearRatioMsg` | Sets `gearRatioEnabled = true`, callback(success) |

#### handleWriteEnableGearRatioMsg

On successful ACK (response length == 0):
- Sets a QVariant property `gearRatioEnabled = true` in the bike's data model
- Calls `HidReadWaitTimer::msgReceived()` to validate the response
- Reports success via the completion callback

#### Feature Gates

The `startEntryPoint` performs multiple checks before writing:

1. **Data validity**: `chainring != 0 AND cassette_low != 0 AND cassette_high != 0`
2. **Motor support**: `motorSupportsGearRatio()` must return true
3. **Feature flag**: `sub_894110(this[28], 7)` for Brose motors or
   `sub_894110(this[28], 8)` for PLW ("AF"-prefix firmware) motors
4. **Backend permission**: `sub_90F9B0()` checks a server-side config map

#### Motor Type Detection (motorSupportsGearRatio)

At `0x90FFE0`, the motor firmware version string is inspected:

- If firmware contains `"AF"` prefix: **PLW motor** -- always supports gear ratio
- Otherwise: **Brose motor** -- checks firmware version `>= 7.1.65535.65535`
  (version comparison using four uint16 words at the firmware data pointer)

---

## 4. DaytonMotorParametersVersionWriter

### Protocol

Uses cmd `0x1D` (29 = write motor extended parameters) with sub-command `0x01`.

#### Outgoing Command

| Cmd | Sub-cmd | Hex | Payload len | Payload layout | Description |
|-----|---------|-----|-------------|----------------|-------------|
| `0x1D` | `0x01` | 29, 1 | 2 | `[0x01, version_byte]` | Write motor parameters version |

The `version_byte` is read from `this+124` (a member field set by the caller).

#### Response Handling

| Response length | Interpretation |
|----------------|----------------|
| 0 | Success: "Handle Write Motor Parameters Version Msg" |
| != 0 | Error: `"general_protocol_error"` |

#### Entry Point Logic (startEntryPoint)

At `0x8A1190`, the entry point has two skip conditions:

1. **Skip flag**: If `this+125 == 0`, skip the write entirely (callback success).
2. **Motor type check**: If firmware contains `"AF"` prefix (PLW motor), skip
   (callback success). Only Brose motors need a parameters version write.
3. **Feature flag**: `sub_894110(this[28], 26)` must return true.

If all conditions pass, `requestWriteMotorParametersVersion()` is called.

---

## 5. DaytonMotorCrcWriter

### Protocol

Uses cmd `0x1D` (29 = write motor extended parameters) with sub-command `0x09`.

#### Outgoing Command

| Cmd | Sub-cmd | Hex | Payload len | Payload layout | Description |
|-----|---------|-----|-------------|----------------|-------------|
| `0x1D` | `0x09` | 29, 9 | 5 | `[0x09, crc[0], crc[1], crc[2], crc[3]]` | Write motor CRC checksum |

The CRC is a 4-byte value (`QVector<unsigned char>`) provided by the caller.

#### Response Handling

| Response length | Interpretation |
|----------------|----------------|
| 0 | Success: "Motor crc was set" |
| != 0 | Error: `"general_protocol_error"` |

#### Entry Point Logic (startEntryPoint)

At `0x8A04F0`:

1. Allocates a default 4-byte zero-filled CRC buffer.
2. Calls `getFilePath()` to locate the CRC file.
3. **If file path is empty**: logs "File path is empty, write default crc" and
   writes the zero-filled CRC.
4. **If file exists**: reads the CRC from the file via `this[29]->readFile()`.
   The CRC data is stored at `this[30]` (a QByteArray).
5. **If CRC data length != 4**: logs "No data, write default crc" and falls back
   to the zero-filled buffer.
6. Calls `requestWriteCrc()` with the CRC data.

#### getFilePath (0x89FCC0)

Searches for `*.chk` files in the same directory as the firmware file
(`this[14] + 44` = firmware file path). Uses `QDir::entryList("*.chk")`.
Returns the absolute path to the first `.chk` file found, or empty string
if none exist.

---

## Dayton Frame Structure (Context)

All commands above are wrapped in the standard Dayton DLE STX frame for
transport over 64-byte USB HID reports:

```
[DLE] [STX] [CMD] [LEN] [DATA...] [CHKSUM] [DLE] [ETX]
```

Where:
- `DLE` = 0x10, `STX` = 0x02, `ETX` = 0x03
- `CMD` = the command byte from the DaytonMessage (0x18, 0x1D, or 0x22)
- `LEN` = payload length
- `DATA` = sub-command byte + parameters
- `CHKSUM` = checksum of CMD + LEN + DATA bytes

The frame is packed into 64-byte HID output reports. Responses arrive as HID
input reports with the same framing. ACK responses echo the command byte;
NAK responses use a different command byte and include an error code.

## Extended Motor Command ID Reference

| Sub-cmd | Hex | Direction | Used by | Description |
|---------|-----|-----------|---------|-------------|
| 1 | `0x01` | Write (`0x1D`) | ParametersVersionWriter | Motor parameters version |
| 9 | `0x09` | Write (`0x1D`) | CrcWriter | Motor CRC checksum |
| 10 | `0x0A` | Write (`0x1D`) | GearRatioWriter | Gear ratio values |
| 11 | `0x0B` | Write (`0x1D`) | GearRatioWriter | Enable gear ratio |
| 12 | `0x0C` | Read (`0x18`) | CalibrationSupported | Calibration support flag |

## Implementation Notes

- **Error handling**: All write operations check the return value of `sendMsg()`.
  On failure, they log `"general_hmi_write_data_failed"` and report failure.
- **Response validation**: All response handlers check `response.length`.
  Non-zero length on write ACKs indicates `"general_protocol_error"`.
- **HidReadWaitTimer** (`sub_8C53F0`): Validates that responses match expected
  cmd/sub-cmd pairs. Stops the read timeout timer on receipt.
- **Feature gates**: Gear ratio and parameters version writes are gated on
  motor type (PLW vs Brose), firmware version, and server-side feature flags.
  The `sub_894110` function checks feature flag indices in a configuration map.
- **Motor types**: PLW motors have `"AF"` in their firmware version string;
  all others are Brose. PLW motors always support gear ratio but skip
  parameters version writes. Brose motors need firmware >= 7.1.x.x for
  gear ratio support.
- **Calibration safety**: Motor calibration physically spins the motor.
  The bike should be on a stand with the rear wheel free. The 1-second
  poll interval and NAK error code 4 (timeout) provide safety boundaries.
- **CRC source**: The `.chk` file alongside the firmware binary provides
  the 4-byte CRC. If missing, a zero CRC (0x00000000) is written as default.
