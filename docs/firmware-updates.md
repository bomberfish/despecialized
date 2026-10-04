# Firmware Update (DFU) Protocol

Reverse-engineered from Turbo Studio v2.18.609 (sbc-updater-tool.exe).

## Overview

Firmware updates use a multi-step DFU protocol over the Dayton framing. The base class `DaytonDeviceFwUpdater` implements the core state machine, with subclasses for each device type:

| Updater Class | Target Device |
|---|---|
| DaytonHmiUpdater | HMI (TCDW2 head unit) |
| DaytonMotorUpdater | Motor controller |
| DaytonBatteryUpdater | Battery BMS |
| DaytonBleUpdater | BLE module |
| DaytonStUpdater | ST microcontroller |
| DaytonDualUpdater | Dual firmware (coordinates two updates) |
| DaytonMotorParamsUpdater | Motor parameter tables |
| DaytonMotorProxyFwUpdater | Motor proxy firmware |

## DFU State Machine

The update flow follows a strict state machine:

```
startEntryPoint
    ↓
[Load firmware file from disk]
    ↓
[Compute CRC32 of firmware data]
    ↓
[Pad data to page size if needed]
    ↓
requestStartDfu  ──→  handleMsg (state=0)
    ↓
sendNextPage  ──→  handleMsg (state=0, loop)
    ↓                     ↓ (all pages sent)
    └─────────────────  sendCrc
                          ↓
                    requestDfuStatus  ──→  handleMsg (state=1)
                          ↓
                       [Complete]
```

## DFU Commands

| Step | Cmd Byte | Sub-Cmd | Payload | Description |
|---|---|---|---|---|
| Start DFU | 0x02 | 0x01 | [dfu_type] | Initiates DFU, sends device type |
| Write Page | 0x03 | varies | [page_num LE16] [page_data...] | Writes one firmware page |
| Send CRC | 0x03 | 0x08 | [total_pages LE16] [crc32 LE32] [0xFF 0xFF] | Sends final CRC |
| Read Status | 0x06 | — | (empty) | Requests DFU completion status |

### DFU Type Byte

Each device has a unique DFU type identifier (set by `getDfuType()` virtual). This tells the target device which firmware is being updated.

### Page Structure

- Firmware data is split into pages of fixed size (device-specific, stored at `this+128`)
- If the total size isn't a multiple of the page size, it's padded with `0xFF` bytes
- Each page is sent with a 2-byte LE page number prefix
- Progress is reported as `page / totalPages * 100%` at configurable intervals

### CRC Calculation

A CRC32 is computed over the entire firmware data (before padding):
- Uses a precomputed CRC32 table at `0x00BEF128`
- Initial value: `0xFFFFFFFF` (seeded as -1)
- Final XOR: inverted (`~crc`)
- Standard CRC-32/ISO-HDLC (same as zlib)

### NAK Handling

If the device sends a NAK:
- NAK code 9: Retry from start (any state)
- NAK code 15: Retry from start (only if current state is "sending CRC", state=3)
- NAK code 16: Retry from start (only if current state is "requesting DFU status", state=2)
- Other NAK codes: Abort with error

### Status Response

After CRC is sent, the host requests DFU status. The response indicates success or failure:
- Status 0: Success — firmware accepted
- Any other: Error — `"Wrong dfu status"` logged

## Firmware Source

Firmware files are downloaded from Specialized's server:
- Endpoint: `/mc-component-service/firmware_bundles/by_components` or `/mc-component-service/firmware_bundles/by_component_system`
- Managed by `servermanager::FirmwareManager`
- Files are cached locally under `firmwares-cache`
- Each firmware has a `firmwareBundleId` matching the bike's bundle

## Implementation Notes

- **Server dependency**: Firmware files MUST be downloaded from Specialized's server. There is no way to create or supply custom firmware through this protocol.
- **DFU is destructive**: A failed update can brick the device. Turbo Studio has retry logic and NAK handling to mitigate this.
- **BMS shutdown**: `DaytonDeviceFwUpdater::sendBMSShutdownCommand` can shut down the battery BMS — this is called during certain update sequences.
- **Dual DFU**: `DaytonDualUpdater` coordinates two firmware updates in sequence (e.g., HMI + BLE), with `isDualDfuAllowed` feature check.
- **Pre-update reporting**: `PreUpdateReporter` uploads device state to Specialized's server before starting an update.
- **For Despecialized**: DFU support is possible but risky without firmware files. We could support it if users supply their own firmware files (e.g., from a Turbo Studio cache directory), but should NOT attempt to download from Specialized's servers without proper auth. This is a "medium" priority feature — useful for advanced users, dangerous for beginners.
