# Specialized Turbo Vado — Reverse Engineering

Reverse engineering the 2025 Specialized Turbo Vado e-bike's communication protocols,
with the goal of understanding and modifying the speed limit configuration.

**Bike**: 2025 Specialized Turbo Vado  
**Serial**: `WSBC001025240X`  
**Model Year**: 2026  
**Current Speed Class**: `20mph`  
**HMI**: TCDW2 (Turbo Connect Display Wireless 2), serial `195858`, HW `A.3.4`  
**Motor Firmware**: `E06855-200250415-1-0007`, serial `36298100040325000000`  
**OEM**: Dayton Industrial Co., Ltd. (Hong Kong), FCC ID `O4GTCDW2`

---

## Project Status

### What works
- Full USB HID communication with the TCDW2 via Dayton DLE STX protocol
- Reading all HMI info (serial, HW version, speed class, protocol versions, etc.)
- Reading all 28 drive parameters and motor info
- Writing drive parameters (27 of 28 are writable via cmd 0x21)
- Writing HMI info with erase-before-write protocol (cmd 0x08)
- Complete protocol documentation (43 command IDs mapped)

### What's in progress
- Ride testing wheel circumference mod (1576mm) for 45 km/h effective assist cutoff
- Speedometer reads ~73% of actual — acceptable tradeoff vs hardware dongle

### Key findings
- **Three-layer speed control**: HMI string (writable), drive params (writable), motor FW limit (read-only)
- **Motor speed limit is a hard assist cutoff**: 33.0 km/h — motor stops assisting above this
- **Wheel circumference mod works**: Same principle as SpeedBox/Badass Box dongles — make the motor think you're going slower by reporting a smaller wheel size
- **Erase-before-write**: HMI writes require a magic erase step first (`0xE41FAE6B`), otherwise NAK 0x08 "Invalid state"
- **Test mode is for pre-sale only**: Dealer/B2B feature for demos before activation, won't bypass speed limits on an activated bike
- **No authentication needed**: USB protocol requires no login, encryption, or pairing
- **Secondary max speed subs (0x23/0x28) not supported**: This HMI firmware doesn't support them

---

## Directory Structure

```
specialized-bs/
├── README.md                      # This file
├── docs/
│   ├── dayton-usb-commands.md     # Complete Dayton USB protocol reference (43 commands)
│   ├── turbo-studio-protocol.md   # Turbo Studio server API, auth, firmware update protocol
│   └── PROTOCOL_ANALYSIS.md       # BLE protocol analysis (libturbo-core.so)
├── tools/
│   ├── usb/
│   │   ├── usb_speed_tool.py      # PRIMARY TOOL — read/write speed settings
│   │   ├── usb_speed_probe.py     # Full USB protocol probe (all commands)
│   │   ├── usb_dayton_v2.py       # Reference Dayton frame builder/parser
│   │   ├── usb_dayton.py          # Earlier Dayton protocol implementation
│   │   ├── usb_probe.py           # Generic USB HID probe
│   │   ├── usb_scan.py            # USB device scanner
│   │   ├── usb_connect.py         # USB connection experiments
│   │   ├── usb_smp_test.py        # SMP (Simple Management Protocol) test
│   │   ├── usb_hid_test.c         # C HID test program
│   │   └── usb_hid_test2.c        # C HID test program v2
│   ├── ble/
│   │   ├── ble_scan.py            # BLE device scanner
│   │   ├── ble_connect.py         # BLE connection test
│   │   ├── ble_handshake.py       # BLE handshake implementation
│   │   ├── ble_pair_and_handshake.py  # Combined pair + handshake
│   │   ├── ble_force_pair.py      # Force pairing attempt
│   │   ├── ble_pair.swift         # Swift BLE pairing (macOS)
│   │   └── ble_pair2.swift        # Swift BLE pairing v2
│   ├── fetch_firmware.py          # Download firmware from Specialized API
│   ├── fetch_key.py               # Fetch encryption keys from API
│   ├── get_serial.py              # Read bike serial via USB
│   ├── turbo_connect.py           # Turbo Connect protocol implementation
│   └── bike_key.json              # Saved encryption key data
├── Turbo Studio/                  # Turbo Studio v2.18.609 (extracted, IDA-analyzed)
│   └── sbc-updater-tool.exe       # Main binary (IDA instance: 53a26f3b3ae2)
├── Specialized/Turbo Studio/      # Older Turbo Studio v2.8.312 (IDA instance: 9b57095a42b0)
├── native/lib/                    # Android native libs from Specialized app
│   └── arm64-v8a/libturbo-core.so # Core protocol library (IDA instance: 8e6c0cdeb41b)
├── apk/                           # Specialized Android app APK files
├── apktool-out/                   # apktool decompilation output
├── jadx-out/                      # JADX decompilation output
├── decompiled/                    # Additional decompilation output
├── turbo-studio-2.18/             # Turbo Studio 2.18 installer + extracted firmware
├── turbo-studio-extracted/        # Turbo Studio v2.8.312 extraction artifacts
├── turbo-studio-7z/               # 7z extraction artifacts
├── turbo-studio-app/              # App extraction artifacts
├── turbo-studio-deep/             # Deep extraction artifacts
└── turbo-studio-wineprefix/       # Wine prefix for running Turbo Studio
```

---

## Quick Start

### Read current speed settings
```bash
cd tools/usb
python3 usb_speed_tool.py read
```

### Change speed class (e.g., 20mph → 28mph)
```bash
python3 usb_speed_tool.py write-speed 28mph
```
Valid classes: `20mph`, `25kph`, `28mph`, `25kphTW`, `25kphJP`, `15kph`, `10mph`

### Write a drive parameter
```bash
python3 usb_speed_tool.py write-param 0x10 28,28,125,5,5,50,28
```

### Run full protocol probe
```bash
python3 usb_speed_probe.py
```

### Requirements
```bash
pip install hidapi
```

---

## Protocol Summary

### Dayton USB HID Protocol

The TCDW2 communicates over USB HID using the Dayton DLE STX framing protocol.
No authentication or encryption. Full details in `docs/dayton-usb-commands.md`.

**Frame format**: `[0x10][0x02][cmdId][len_lo][len_hi][data...][checksum][zero-pad to 64]`

**Key commands**:
| Cmd | Name | Direction |
|-----|------|-----------|
| 0x01 | Get HMI Info | Read |
| 0x08 | Write HMI Info | Write (erase first!) |
| 0x18 | Get Motor Info | Read |
| 0x20 | Get Drive Parameters | Read |
| 0x21 | Write Drive Parameters | Write |
| 0xFD | Test Mode | Write |
| 0xFF | NAK (error) | Response |

### Speed Limit Architecture

```
┌─────────────────────────────────────────────────────────┐
│ Layer 1: HMI Speed String                               │
│   cmd 0x08 type 0x05 → "28mph" (was "20mph")            │
│   WRITABLE (erase + write), no auth                     │
├─────────────────────────────────────────────────────────┤
│ Layer 2: Drive Parameters                               │
│   cmd 0x21 sub 0x10 → [28, 28, 125, 5, 5, 50, 28]     │
│   WRITABLE, 27 of 28 sub-cmds accept writes            │
├─────────────────────────────────────────────────────────┤
│ Layer 3: Motor Firmware Limit                           │
│   cmd 0x18 sub 0x06 → 330 (33.0 km/h / 20.5 mph)      │
│   READ-ONLY — hard assist cutoff in motor controller    │
├─────────────────────────────────────────────────────────┤
│ Layer 4: Wheel Circumference (the bypass)               │
│   cmd 0x1D sub 0x05 → 1576mm (was 2150mm)              │
│   WRITABLE — makes motor underestimate actual speed     │
│   Effective cutoff: 33 km/h measured = 45 km/h actual   │
└─────────────────────────────────────────────────────────┘
```

### Original Values (for restore)

| Parameter | Original | Current | Restore Command |
|-----------|----------|---------|-----------------|
| Wheel circumference | 2150mm | 1576mm | `write motor sub 0x05 = [0x66, 0x08]` |
| HMI speed string | `20mph` | `28mph` | `write-speed 20mph` |
| Drive param sub 0x10 | `[20,20,125,5,5,50,20]` | `[28,28,125,5,5,50,28]` | `write-param 0x10 20,20,125,5,5,50,20` |

### IDA Databases

Three binaries are loaded in IDA for analysis:

| Binary | Instance ID | Purpose |
|--------|-------------|---------|
| `Turbo Studio/sbc-updater-tool.exe` (v2.18.609) | `53a26f3b3ae2` | Primary — all Dayton protocol classes |
| `Specialized/Turbo Studio/sbc-updater-tool.exe` (v2.8.312) | `9b57095a42b0` | Older version comparison |
| `native/lib/arm64-v8a/libturbo-core.so` | `8e6c0cdeb41b` | Android BLE protocol implementation |

### Encryption

- AES key: `53c68c549ad5b9ab8bc10e1162ca401b`
- Production key: `nZr4u7x!A%D*G-Ka`
- BLE protocol version: 0x33 (51)
- USB protocol version: 0x29 (41)

---

## NAK Error Codes

| Code | Meaning |
|------|---------|
| 0x00 | No error |
| 0x01 | Sequence error |
| 0x02 | Unknown command |
| 0x03 | Command error |
| 0x04 | Timeout |
| 0x05 | Data error |
| 0x06 | Busy |
| 0x07 | Data not found |
| 0x08 | Invalid state |
| 0x09 | Battery too low |
| 0x0A | Unknown motor error |
| 0x0B | Hmi in bootloader |
| 0x0C | Crc error |
| 0x0D | Unknown error |
| 0x0E | Internal battery too low |
| 0x0F | Battery is charging |
| 0x10 | Authentication failed |
