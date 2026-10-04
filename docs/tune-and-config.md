# Tune System and Configuration Protocol

Reverse-engineered from Turbo Studio v2.18.609 (`sbc-updater-tool.exe`), IDA database instance `53a26f3b3ae2`.

---

## Overview

This document covers the Dayton USB protocol commands used for tune parameters, RTC timestamps,
timezone settings, china beeper flags, drive mode selection, limp mode toggling, and speed testing.
All commands use DLE STX framing over 64-byte HID reports.

The wire-level message structure is:

```
DaytonMessage {
  u8  cmd;        // command byte (see table below)
  u8  _pad;       // padding/unused
  u16 data_len;   // length of the data payload
  QByteArray data; // payload bytes (sub-ID + value)
}
```

All responses share the same DaytonMessage structure, where `data_len == 0` indicates success (ACK)
for write commands, and `data_len > 0` carries response data for reads.

---

## Classes Table

| Class | Source file | Purpose | Cmd byte |
|-------|------------ |---------|----------|
| DaytonTune | `daytontune.cpp` | Orchestrator: reads config, builds HMITune, dispatches to reader/writer | -- |
| DaytonTuneReader | `daytontunereader.cpp` | Reads 8 tune parameters sequentially | `0x20` |
| DaytonTuneWriter | `daytontunewriter.cpp` | Writes 8 tune parameters sequentially | `0x21` |
| DaytonTimestampSetter | `daytontimestampsetter.cpp` | Writes RTC timestamp to HMI | `0x09` |
| DaytonTimezoneSetter | `daytontimezonesetter.cpp` | Writes timezone offset to HMI | `0x0B` |
| DaytonChinaBeeperFlagWriter | `daytonchinabeeperflagwriter.cpp` | Writes china beeper enable/disable | `0x08` |
| DaytonCurrentDriveModeSetter | `daytoncurrentdrivemodesetter.cpp` | Sets active drive mode | `0x21` |
| DaytonLimpModeSetter | `daytonlimpmodesetter.cpp` | Toggles limp mode | `0x21` |
| DaytonFastBikeDetector | `daytonfastbikedetector.cpp` | Reads limp mode status | `0x20` |
| DaytonSpeedTest | `daytonspeedtest.cpp` | Reads motor speed during speed test | `0x1B` |

---

## Command Reference

| Cmd byte | Direction | Description | Sub-ID field |
|----------|-----------|-------------|--------------|
| `0x01` | Read | Read HMI info | data[0] = HmiInfo enum |
| `0x08` | Write | Write HMI info | data[0] = HMI sub-ID, data[1..N] = value |
| `0x09` | Write | Write HMI timestamp | data[0..3] = epoch seconds (4 bytes LE) |
| `0x0B` | Write | Write HMI timezone | data[0..N] = timezone fields |
| `0x1B` | Read | Read motor speed | no payload |
| `0x20` | Read | Read tune/drive param | data[0] = parameter index or sub-ID |
| `0x21` | Write | Write tune/drive param | data[0] = sub-ID, data[1..N] = value |

---

## DaytonTune (Orchestrator)

**Source:** `daytontune.cpp`
**Function addresses:** configureDeviceTuneCapabilities at `0x0090D9A0`, onRequestReadTuneParameters at `0x0090E0F0`, onRequestWriteTuneParameters at `0x0090E180`

### Role

DaytonTune is the high-level coordinator. It does not send wire commands itself.
Instead it:

1. Determines which tune parameters the connected bike supports based on the bike model
   string (checked via `configureDeviceTuneCapabilities`)
2. Builds an `HmiTuneCapabilities` bitmask (8 bytes, one per parameter) indicating support
3. Passes the capabilities to both the Reader and Writer via `setDeviceTuneCapabilities`
4. On read request: starts the Reader state machine
5. On write request: populates the `HMITune` struct from QML QMap values and starts the Writer

### HMITune Struct (17 bytes)

Built in `onRequestWriteTuneParameters` from a `QMap<QString, QVariant>`:

| Offset | Size | Field | QMap key |
|--------|------|-------|----------|
| 0 | 1 | support_enabled | (computed from capabilities) |
| 1 | 1 | support_value | `support` |
| 2 | 1 | support_value2 | `support` (second value) |
| 3 | 1 | support_value3 | `support` (third value) |
| 4 | 1 | support_value4 | -- |
| 5 | 1 | peakPower_enabled | (computed from capabilities) |
| 6 | 1 | peakPower_value | `peakPower` |
| 7 | 1 | peakPower_value2 | `peakPower` (second) |
| 8 | 1 | peakPower_value3 | `peakPower` (third) |
| 9 | 1 | peakPower_value4 | -- |
| 10 | 1 | accResponse_value | `accResponse` |
| 11 | 1 | accResponse_value2 | -- |
| 12 | 1 | shuttleMode | `shuttleMode` |
| 13 | 1 | overBoost | `overBoost` |
| 14 | 1 | beeperMode | `beeperMode` |
| 15 | 1 | stealthMode | `stealthMode` |
| 16 | 1 | rangeExtenderFirst | `rangeExtenderFirst` |

### HmiTuneCapabilities (8 bytes)

Each byte is a boolean flag. If 0, that parameter is skipped during read/write iteration.

| Offset | Tune param index | Parameter |
|--------|-----------------|-----------|
| 0 | 0 | Support |
| 1 | 1 | PeakPower |
| 2 | 4 | AccResponse |
| 3 | 3 | OverBoost |
| 4 | 2 | ShuttleMode |
| 5 | 7 | StealthMode |
| 6 | 6 | BeeperMode |
| 7 | 5 | RangeExtenderFirst |

Note: the mapping from capabilities byte offset to tune parameter index is NOT sequential.
The switch in `requestNextTuneParameter` maps: case 0 -> caps[0], case 1 -> caps[1],
case 2 -> caps[4], case 3 -> caps[3], case 4 -> caps[2], case 5 -> caps[7],
case 6 -> caps[5], case 7 -> caps[6].

---

## DaytonTuneReader

**Source:** `daytontunereader.cpp`
**Function addresses:** handleMsg at `0x0090CA00`, startEntryPoint at `0x0090D5F0`, requestNextTuneParameter at `0x0090D1E0`, checkResponseLength at `0x0090C870`, setDeviceTuneCapabilities at `0x0090D560`

### Read Protocol

1. `startEntryPoint` resets the parameter index to -1 and clears the 17-byte tune data buffer
2. Calls `requestNextTuneParameter` which increments the index and checks capability flags
3. For each supported parameter, sends cmd `0x20` with payload `[param_index]`
4. Unsupported parameters (capability flag == 0) are recursively skipped
5. When index exceeds 7, signals completion (success = true)

### Wire format (read request)

```
Cmd: 0x20
Data length: 1
Data: [param_index]   (0x00 through 0x07)
```

### Wire format (read response)

The first byte of response data is the param_index (sub-command echo).
Response `data_len` field carries the expected data length:

| Index | Parameter | Expected data_len | Data format |
|-------|-----------|-------------------|-------------|
| 0 | Support | 6 | byte[0]=param_idx, byte[1..5]=support data |
| 1 | PeakPower | 6 | byte[0]=param_idx, byte[1..5]=peak power data |
| 2 | ShuttleMode | 2 | byte[0]=param_idx, byte[1]=mode (0/1) |
| 3 | OverBoost | 2 | byte[0]=param_idx, byte[1]=mode (0/1) |
| 4 | AccResponse | 3 | byte[0]=param_idx, byte[1..2]=response values |
| 5 | RangeExtenderFirst | 2 | byte[0]=param_idx, byte[1]=mode (0/1) |
| 6 | BeeperMode | 2 | byte[0]=param_idx, byte[1]=mode (0/1) |
| 7 | StealthMode | 2 | byte[0]=param_idx, byte[1]=mode (0/1) |

### Error handling

- Response length mismatch: logs critical, signals failure
- Send failure: logs critical, signals "general_hmi_write_data_failed" error
- Unknown param index in response: logs warning, signals failure

---

## DaytonTuneWriter

**Source:** `daytontunewriter.cpp`
**Function addresses:** handleMsg at `0x0090F010`, startEntryPoint at `0x0090F230`, writeNextTuneParameter at `0x0090F2C0`, writeTuneParameter at `0x0090F660`, setTuneParameters at `0x0090F1A0`, setDeviceTuneCapabilities at `0x0090F110`

### Write Protocol

1. `startEntryPoint` resets parameter index to -1
2. Calls `writeNextTuneParameter` which increments index, checks capability flags
3. For each supported parameter, calls `writeTuneParameter(data_ptr, data_len)`
4. After each write, sleeps 100ms (`QThread::msleep(0x64)`)
5. Expects ACK response with `data_len == 0` (status field)
6. When index exceeds 7, signals completion

### Wire format (write request)

```
Cmd: 0x21
Data length: varies (see table)
Data: [param_index, value_bytes...]
```

| Index | Parameter | Wire payload | Total data_len |
|-------|-----------|-------------|----------------|
| 0 | Support | [0x00, v0, v1, v2, v3, v4] | 6 |
| 1 | PeakPower | [0x01, v0, v1, v2, v3, v4] | 6 |
| 2 | ShuttleMode | [0x02, mode] | 2 |
| 3 | OverBoost | [0x03, mode] | 2 |
| 4 | AccResponse | [0x04, v0, v1] | 3 |
| 5 | RangeExtenderFirst | [0x05, mode] | 2 |
| 6 | BeeperMode | [0x06, mode] | 2 |
| 7 | StealthMode | [0x07, mode] | 2 |

### Wire format (write response / ACK)

```
Cmd echo: (same as sent)
Status: 0x0000 = success, non-zero = error
Data: empty
```

On success, `handleMsg` calls `writeNextTuneParameter` to advance to the next parameter.
On error (status != 0), signals "general_protocol_error".

---

## DaytonTimestampSetter

**Source:** `daytontimestampsetter.cpp`
**Function addresses:** requestWriteTimestamp at `0x008F5DA0`, handleMsg at `0x008F5C60`, startEntryPoint at `0x008F5FA0`

### Protocol

Writes the current system time as a Unix epoch (seconds since 1970-01-01) to the bike's RTC.

### Wire format (write request)

```
Cmd: 0x09
Data length: 4
Data: [epoch_byte0, epoch_byte1, epoch_byte2, epoch_byte3]
```

The 4-byte epoch is obtained from `QDateTime::currentSecsSinceEpoch()` and written as individual
bytes in **little-endian** order (bytes are iterated with index 0..3 from the __int64 value,
which on x86 LE means least-significant byte first).

### Wire format (response)

```
Status: 0x0000 = success ("Timestamp was set")
Status: non-zero = error ("general_protocol_error")
```

### Implementation notes

- The function iterates 4 times, appending one byte of the epoch value each iteration
- No sub-ID is used; the full 4-byte payload is the timestamp value
- On success, stops the HidReadWaitTimer and signals completion

---

## DaytonTimezoneSetter

**Source:** `daytontimezonesetter.cpp`
**Function addresses:** sendCommand at `0x008F85B0`, requestWriteTimezone/requestWriteAutoTimezone/startEntryPoint at `0x008F86A0`, handleMsg at `0x008F8470`

### Protocol

Writes the local timezone offset to the bike. Two modes exist:

1. **Simple timezone** (HMI protocol version < 14): sends only the offset
2. **Auto timezone** (HMI protocol version >= 14): sends offset + padding + DST flag

### Timezone offset calculation

```
offset = (local_datetime - utc_datetime).total_seconds() / 60 / 15
```

The offset is expressed in **quarter-hour increments** as a signed byte.
Example: UTC+5:30 = 330 minutes / 15 = 22 (0x16).

Computed in helper function at `0x008F88E0`:
- Gets current local time and current UTC time
- Calculates the difference in seconds
- Divides by 60 (to minutes), then by 15 (to quarter-hours)
- Returns as a `char` (signed 8-bit)

### Wire format (simple timezone, HMI version < 14)

```
Cmd: 0x0B
Data length: 1
Data: [tz_offset_quarters]
```

### Wire format (auto timezone, HMI version >= 14)

```
Cmd: 0x0B
Data length: 3
Data: [tz_offset_quarters, 0x00, is_dst]
```

Where:
- `tz_offset_quarters`: signed byte, timezone offset in 15-minute units
- `0x00`: padding byte (always zero)
- `is_dst`: boolean byte from `QDateTime::isDaylightTime()` (1 = DST active, 0 = not)

### Response

Same ACK pattern: status 0 = success ("Timezone was set"), non-zero = error.

---

## DaytonChinaBeeperFlagWriter

**Source:** `daytonchinabeeperflagwriter.cpp`
**Function addresses:** writeChinaBeeperFlag at `0x00895A70`, handleMsg at `0x00895890`, startEntryPoint at `0x008959E0`

### Protocol

Writes the China-market beeper flag to HMI info. The China beeper produces an audible tone
when the bike exceeds the speed limit (required by Chinese regulations).

### Wire format (write request)

```
Cmd: 0x08 (Write HMI Info)
Data length: 2
Data: [0x11, flag_value]
```

Where:
- `0x11` (17 decimal) is the HMI info sub-ID for the china beeper register
- `flag_value` is stored at object offset +116, a single byte (0 = off, 1 = on)

### Response

```
Status: 0x0000 = success ("Completed")
Status: non-zero = error ("general_protocol_error")
```

---

## DaytonCurrentDriveModeSetter

**Source:** `daytoncurrentdrivemodesetter.cpp`
**Function addresses:** requestWriteMotorDriveMode at `0x009187A0`, handleMsg at `0x009186A0`

### Protocol

Sets the currently active drive mode on the motor controller. This is a drive-param write
command that takes immediate effect (unlike tune parameters which are configuration values).

### DriveMode Enum

| Value | Name |
|-------|------|
| 0 | NoDriveMode |
| 1 | EcoDriveMode |
| 2 | TrailDriveMode |
| 3 | TurboDriveMode |
| 4 | CustomDriveMode |

### Wire format (write request)

```
Cmd: 0x21 (Write drive param)
Data length: 2
Data: [0x0F, drive_mode]
```

Where:
- `0x0F` (15 decimal) is the drive-param sub-ID for the current drive mode
- `drive_mode` is the DriveMode enum value (0-4), stored at object offset +116

### Response

```
Status: 0x0000 = success
Status: non-zero = error ("general_protocol_error")
```

### Prerequisite check

Before sending, the code checks HMI support flag 13 (`sub_894110(hmi_support, 13)`).
If the HMI doesn't support drive mode writing, the request is silently dropped.

---

## DaytonLimpModeSetter

**Source:** `daytonlimpmodesetter.cpp`
**Function addresses:** requestWriteLimpMode at `0x009009D0`, handleMsg at `0x00900880`

### Protocol

Toggles the motor's limp mode. Limp mode reduces motor power output, typically used for
safety or diagnostic purposes.

### LimpMode Enum

| Value | Name |
|-------|------|
| 0 | Invalid |
| 1 | NotActive |
| 2 | AlgoOnlyActive |
| 3 | DetectionActive |
| 4 | DetectedOnce |
| 5 | Permanent |

### Wire format (write request)

```
Cmd: 0x21 (Write drive param)
Data length: 2
Data: [0x17, limp_mode]
```

Where:
- `0x17` (23 decimal) is the drive-param sub-ID for limp mode
- `limp_mode` is the LimpMode enum value, stored at object offset +120

### Wire format (read request, via DaytonFastBikeDetector)

```
Cmd: 0x20 (Read drive param)
Data length: 1
Data: [0x17]
```

### Wire format (read response)

```
Data length: 2
Data: [0x17, limp_mode_status]
```

The response byte is the current limp mode status. The reader at `0x009193D0` logs it
as a hex value and stores it.

### Response (write ACK)

```
Status: 0x0000 = success ("Limp mode was set")
Status: non-zero = error ("general_protocol_error")
```

### Prerequisite check

Before sending, checks HMI support flag 31 (`sub_894110(hmi_support, 31)`).

---

## DaytonSpeedTest

**Source:** `daytonspeedtest.cpp`
**Function addresses:** requestReadSpeed at `0x008F44D0`, handleMsg at `0x008F4010`, startEntryPoint at `0x008F4640`

### Protocol

Reads the current motor speed for speed testing. The speed test runs as a polling loop:
1. Starts a timeout timer and a 100ms poll timer
2. Every 100ms, sends a read-speed command
3. If speed > 0, reports success
4. If speed == 0, restarts the 100ms poll timer (keep polling)
5. If the timeout expires before a non-zero speed is read, reports failure

### Wire format (read request)

```
Cmd: 0x1B (27 decimal)
Data length: 0
Data: (empty)
```

### Wire format (read response)

```
Data length: 2
Data: [speed_lo, speed_hi]   (uint16 little-endian)
```

The speed is read as a `uint16` from the first 2 bytes of response data:
```c
speed = *(unsigned __int16 *)(data + data_offset);
```

### Speed test flow (from startEntryPoint at `0x008F4640`)

1. Reads the timeout value from app config (`app/speedTestTimeout`)
2. Starts a timeout QTimer with that value
3. Starts a 100ms QTimer that triggers `requestReadSpeed` on each tick
4. handleMsg checks:
   - `data_len == 2`: valid response
   - If `speed == 0`: restart the 100ms timer (keep polling)
   - If `speed != 0`: signal success (speed test passed)
   - If `data_len != 2`: signal protocol error
5. Timeout expiration: logs "Speed test failed. Timeout!" and signals failure

### Fake speed test

A `fakeSpeedTest` mode exists (controlled by `app/fakeSpeedTest` config flag) that bypasses
the actual motor communication. When enabled, it logs "Fake motor speed test" and immediately
signals success.

---

## Dayton Frame Structure Summary

All commands share this pattern in the DaytonMessage struct that is passed to the
low-level sender:

```
struct DaytonMessage {
    uint8_t  cmd;       // Command byte (0x01, 0x08, 0x09, 0x0B, 0x1B, 0x20, 0x21)
    uint8_t  _pad;      // Unused
    uint16_t data_len;  // Length of data payload
    QByteArray data;    // Payload bytes
};
```

The low-level sender (accessed via `this->commandSender->send(msg, context)`) wraps this
into DLE STX framing for transmission over 64-byte HID reports.

### Sub-ID Reference

For commands that use sub-IDs (the first byte of the data payload):

| Sub-ID | Used with cmd | Meaning |
|--------|--------------|---------|
| 0x00-0x07 | 0x20 / 0x21 | Tune parameter indices (Support through StealthMode) |
| 0x0F | 0x21 | Current drive mode (DriveModeSetter) |
| 0x11 | 0x08 | China beeper flag (ChinaBeeperFlagWriter) |
| 0x17 | 0x20 / 0x21 | Limp mode (LimpModeSetter / FastBikeDetector) |

---

## Implementation Notes

### Iteration pattern (Tune Read/Write)

Both TuneReader and TuneWriter use the same iteration pattern:
1. Parameter index starts at -1 (0xFF as unsigned byte)
2. On each step, increment index and check capability flag
3. If capability flag is 0, recursively call self (skip to next)
4. If index > 7, iteration is complete
5. Each capability check uses a different offset from the capabilities array
   (the mapping is non-sequential; see HmiTuneCapabilities table above)

### Write timing

TuneWriter inserts a 100ms delay (`QThread::msleep(0x64)`) between each parameter write.
This is critical for protocol stability.

### Error strings for web app error handling

| Error key | Meaning |
|-----------|---------|
| `general_protocol_error` | Response status was non-zero |
| `general_hmi_write_data_failed` | Low-level send failed (device not responding) |

### HMI version gating

- Timezone auto-mode requires HMI protocol version >= 14
- Drive mode writing requires HMI support flag 13
- Limp mode writing requires HMI support flag 31
- China beeper flag is gated by `hmiSupportsChinaBeeper` property

### No authentication required

All commands in this document are sent directly over the Dayton USB protocol without
server authentication, encryption keys, or session tokens. They are purely local operations.
