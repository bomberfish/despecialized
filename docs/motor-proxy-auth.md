# Motor Proxy & Authentication Protocol

Reverse-engineered from Turbo Studio v2.18.609 (sbc-updater-tool.exe).

## Overview

The motor proxy system allows Turbo Studio to send commands through the motor controller to other ECUs (Electronic Control Units) on the CAN bus. This is used for advanced operations like motor configuration patching, firmware updates through the motor, and usage matrix reads.

The motor authentication system establishes a CAN key for secure communication. **This flow requires Specialized's backend server** to derive keys from the motor's master key.

## Command IDs

| Cmd | Hex | Class | Description |
|---|---|---|---|
| 0x18 | 0x18 | DaytonMotorMasterKeyIdReader | Read motor master key ID |
| 0x40 | 0x40 | DaytonMotorProxyCommandWriter | Write proxy command (to ECU) |
| 0x41 | 0x41 | DaytonMotorCanAuthStatusReader / ProxyCommandWriter | Read CAN auth status / proxy command status |
| 0x45 | 0x45 | DaytonMotorCanKeyWriter | Write CAN key |

## Motor Authentication Flow

The `DaytonMotorAuthenticationExecutor` orchestrates a multi-step auth flow:

```
DoCheckAuthentication
    ↓ (reads CAN auth status via cmd 0x41)
DoCheckAuthenticationDone
    ↓ (if not authenticated)
DoReadMotorMasterKey
    ↓ (reads master key via cmd 0x18, sub_cmd 1)
DoRequestBackendCanKey   ← SERVER CALL
    ↓ (sends master key to Specialized's backend, receives CAN key)
DoWriteCanKey
    ↓ (writes CAN key via cmd 0x45)
DoWriteMotorConfig
    ↓ (applies motor configuration)
DoCheckAuthenticationSuccess
```

### Server Dependency

`DoRequestBackendCanKey` sends the motor's master key ID to `servermanager::CanKeyService` which contacts Specialized's backend API. The response contains the derived CAN key. **Without access to this API, motor authentication cannot be completed.**

## Motor Proxy Command Protocol

The proxy command writer sends arbitrary byte arrays through the motor to another ECU:

### Write Command (cmd 0x40)
```
DLE STX [len] 0x40 [payload_len LE16] [payload...] [checksum] DLE ETX
```
The payload is the raw ECU command to forward.

### Read Status (cmd 0x41)
```
DLE STX [len] 0x41 [checksum] DLE ETX
```
Response indicates whether the command has completed.

### Response Handling

1. Send command via 0x40
2. Response with cmd byte 0x40 → call requestCommandStatus (0x41)
3. Status response indicates ready → read response data
4. Timer-based timeout for unresponsive ECUs

## Proxy Session Validator

`DaytonMotorProxySessionValidator` establishes an authenticated session for proxy operations:

- Generates a 74-byte random nonce
- Uses `QByteArray::fromHex` with a hardcoded key (at `0xE764D0`)
- Session initialization involves cryptographic operations
- Required before config writes or firmware updates via proxy

## Usage Matrix Reader

`DaytonMotorProxyUsageMatrixReader` reads motor usage data (odometer, runtime, etc.) through the proxy command interface.

## Proxy Config Writer

`DaytonMotorProxyConfigWriter` patches motor configuration through a multi-step state machine:

```
DoSessionInit → DoPatchBikeConfig → DoWriteConfiguration → DoWriteConfigurationDone
                    ↑                                              ↓ (retry)
                    └──────────────── DoLoop ──────────────────────┘
```

## Implementation Notes for Despecialized

### What works without server auth:
- **Reading CAN auth status** (cmd 0x41) — purely local
- **Reading motor master key ID** (cmd 0x18) — purely local
- **Proxy command forwarding** (cmd 0x40/0x41) — IF the motor is already authenticated

### What requires server auth:
- **Writing CAN key** (cmd 0x45) — key must be derived by Specialized's server
- **Proxy session validation** — uses server-derived session keys
- **Motor config patching** — requires authenticated proxy session

### Recommendation:
- Display auth status in Despecialized (CAN auth status, master key ID)
- Proxy commands are technically possible if the motor is already authenticated (i.e., was previously connected via Turbo Studio)
- Do NOT attempt to replicate the key derivation — this is server-dependent cryptography
- Usage matrix reading may work without auth on some firmware versions
