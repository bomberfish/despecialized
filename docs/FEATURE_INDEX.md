# Despecialized Feature Index

Complete catalog of implementable Turbo Studio features, organized by priority.
Each feature links to its detailed protocol documentation.

## Implementation status

Everything below is implemented in the web app. Protocol code lives in `src/lib/dayton.ts`
(transport) and `src/lib/service.ts` (features); UI lives under `src/routes/service/`.

Features are detected by **probing** — the app sends the read and treats a NAK as "not
supported on this bike" — rather than by Turbo Studio's feature-flag map, whose per-feature
minimum protocol versions come from a config file that isn't in the docs.

✅ = verified on hardware (2026 Turbo Vado 2 5.0) · 🧪 = implemented from the docs, tested
against a simulator only · 🔒 = expert mode only

| Feature | Cmd | UI | Status |
|---------|-----|----|--------|
| HMI info read | 0x01 | Data → Display | ✅ |
| Motor info read | 0x18 | Data → Motor | ✅ |
| Drive param read/write | 0x20/0x21 | Data → Drive | ✅ |
| Speed class write (erase-before-write) | 0x08 type 0x05 | Unlock | ✅ |
| Wheel circumference write | 0x1D sub 0x05 | Unlock | ✅ |
| Multi-packet frames (send + receive) | — | transport | 🧪 |
| Protocol version | 0x01 sub 0x0A | Service hub | ✅ |
| System status bitmask | 0x01 sub 0x09 | Service → Diagnostics | 🧪 |
| Battery info (type, FW, HW, SN, cycles, SOH, SOC, model, max SOC, capacity) | 0x19/0x1A | Service → Battery, Overview | 🧪 (type sub 0x00 ✅) |
| Battery charge limit | 0x19/0x1A sub 0x0C | Service → Battery | 🧪 |
| Event / error log read (auto-detects framing), export | 0x10/0x11 | Service → Diagnostics | 🧪 |
| Error log erase | 0x12 | Service → Diagnostics | 🧪 |
| Tune read/write (8 params, backup/restore JSON) | 0x20/0x21 sub 0x00–0x07 | Service → Ride settings | 🧪 (reads ✅) |
| Drive mode set | 0x21 sub 0x0F | Service → Ride settings | 🧪 |
| China beeper flag | 0x01/0x08 type 0x11 | Service → Ride settings | 🧪 |
| Secondary max speed limit/default | 0x20/0x21 sub 0x23/0x28 | Service → Ride settings | ✅ NAKs on TCDW2 → shown as unsupported |
| Limp mode read / set | 0x20/0x21 sub 0x17 | Service → Ride settings | read ✅, set 🧪🔒 |
| Motor calibration (support check, start/poll/stop) | 0x18 sub 0x0C, 0x22 | Service → Motor | 🧪 (support flag reads 0 on test bike) |
| Live speed test | 0x1B | Service → Motor | 🧪 |
| Live torque sensor | 0x1E | Service → Motor | 🧪 |
| Motor counters | 0x18 sub 0x0D | Service → Motor | ✅ (meaning undocumented) |
| Gear ratio read / write / enable | 0x18/0x1D sub 0x0A/0x0B | Service → Motor | read ✅, write 🧪🔒 |
| Motor CRC / parameters version | 0x18/0x1D sub 0x09/0x01 | Service → Motor | read ✅, write 🧪🔒 |
| Radar, remote, SJB, Enviolo, torque sensor scans (protocol-gated) | 0x23/0x29/0x2B/0x25/0x18 | Service → Components | 🧪 |
| Service reminder read/write | 0x01/0x08 type 0x1D | Service → Maintenance | 🧪 |
| Timestamp + timezone set | 0x09, 0x0B | Service → Maintenance | 🧪 |
| Activation flag | 0x01/0x08 type 0x0D | Service → Maintenance | read ✅, write 🧪🔒 |
| Raw command console (blocks 0x1C, 0xF8–0xFD) | any | Service → Console | 🔒 |
| Error masks write | 0x1D/0x1F/0x21/0x24/0x26 | Console only | 🔒 |
| Lock status read (frame + battery) | 0x31/0x39 | Service → Anti-theft locks | 🧪🔒 |
| Lock status write | 0x32/0x3A | Service → Anti-theft locks | 🧪🔒 |
| HMI identity read/write (model, serial, year) | 0x01/0x08 type 0x02/0x03/0x04 | Service → HMI identity | 🧪🔒 |

### Not implemented

| Feature | Why |
|---------|-----|
| BMS shutdown | Needs a per-battery CAN ID from a lookup table that isn't documented |
| Component log | ACK format for the multi-packet exchange isn't documented |
| Device-specific info (0x01 sub 0x07) | Needs device-type values that aren't documented |
| Feature-flag gating | Min-protocol map is loaded from Turbo Studio config, not in the docs |
| Firmware update, lock key exchange, EOL keys | Require Specialized server auth / signed images |

### Corrections against hardware

- Cmd 0x18/0x1D are multiplexed by sub-command: motor info/params (verified) *and*
  torque sensor (sub 0x0F/0x10) / error masks (sub 0x07/0x08).
- Wheel circumference is motor sub 0x05 (0x18 read / 0x1D write), **not** drive param 0x05 —
  drive param 0x05 is RangeExtenderFirst (reads `0` on the test bike).
- Cmd 0x1C crashed the display when probed; the console blocks it.

## Documentation Index

| File | Contents | Size |
|------|----------|------|
| dayton-usb-commands.md | Complete Dayton USB protocol reference (43 commands) | 19KB |
| turbo-studio-protocol.md | Turbo Studio server API, auth, firmware update protocol | 33KB |
| PROTOCOL_ANALYSIS.md | BLE protocol analysis (libturbo-core.so) | 14KB |
| tune-and-config.md | Tune parameters, timestamp, timezone, drive mode, speed test, limp mode | 18KB |
| system-and-features.md | Feature detection (67 flags), system status, protocol version, fast bike, component log, CAN scanner | 24KB |
| battery-management.md | Battery info, charge limit, BMS shutdown, extender battery | 12KB |
| event-error-logs.md | Event/error log read, error log erase, error masks | 12KB |
| peripheral-scanners.md | Enviolo, radar, SJB, remote control, torque sensor | 10KB |
| motor-calibration.md | Motor calibration state machine, gear ratio, CRC, params version | 14KB |
| motor-speed-settings.md | Secondary speed limit/default, wheel circumference, speed test | 3.5KB |
| service-activity.md | Service activity read/write (due date, active flag, ID) | 2.7KB |
| command-reference.md | Consolidated command byte table with feasibility summary | 4.7KB |

## Implementation Guide for UI Agent

### Adding a new feature to the WebHID library (`src/lib/dayton.ts`):

1. Add the command byte constant (e.g., `CMD_TUNE_READ = 0x20`)
2. Add a read/write method that constructs the DLE STX frame
3. Add response parsing in the message handler
4. Export the method from the module

### Adding a new UI page:

1. Add a route in `src/routes/` following the existing pattern
2. Add navigation entry in `src/lib/nav.ts`
3. Use the state system in `src/lib/state.svelte.ts` for reactive data
4. Follow Material 3 design with m3-svelte components

### Protocol notes:

- All commands use DLE STX framing over 64-byte HID reports
- Sub-commands are the first byte of the payload
- Multi-byte integers are little-endian unless noted
- 100ms delays between sequential writes (tune, error masks)
- Feature flags should be checked client-side before sending commands
- Query protocol version (cmd 0x01, sub 0x0A) first after connecting — it gates feature availability
