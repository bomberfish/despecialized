# 06 - Lock & Security Protocol

Reverse-engineered from `sbc-updater-tool.exe` v2.18.609 (Turbo Studio).

---

## Overview

The Specialized Turbo e-bike has two physical lock devices:
- **BLO** (Battery Lock, index 0) -- battery lock
- **BIL** (Frame Lock, index 1) -- frame lock (referred to as "BIL" in error strings)

The lock system has several layers:
1. **Lock status** -- read/write the lock/unlock state of each device
2. **Key exchange** -- RSA + symmetric key authentication with the lock
3. **EOL key initialization** -- factory end-of-line key provisioning
4. **Encryption key management** -- HMI encryption key read/lock operations
5. **Activation flag** -- bike activation/deactivation flag on HMI
6. **Bike activation** -- full bike activation write (deadline, status)

---

## Lock Index Enum (LockIndex)

```
0 = Battery Lock (BLO)
1 = Frame Lock (BIL)
```

## Lock Device State Enum (LockDeviceState)

Written as a single byte in lock status write commands. Values enumerated via `qt_QMetaEnum_debugOperator` with name "LockDeviceState".

Lock status value 18 (0x12) triggers a "needs inspection" warning.

---

## 1. DaytonLockStatusReader -- Read Lock Status

**Classification: LOCAL-ONLY (USB command to HMI)**

### Protocol

Command structure (DLE STX framing, sent to HMI via USB):
- **Command byte [0]**: selected from table at `0x00BFA8FC` indexed by LockIndex
  - Index 0 (battery lock): `0x31`
  - Index 1 (frame lock): `0x39`
- **Sub-command byte [1]**: `0x01` (appended as data byte)
- Source file: `daytonlockstatusreader.cpp`

### sendCommand (requestReadLockStatus)

```
Packet: [cmd_byte] [0x01]
  cmd_byte = 0x31 for battery lock, 0x39 for frame lock
  sub_cmd  = 0x01 (read lock status)
```

### handleMsg

Expects response with `data_length == 2`. Extracts the lock status byte from `data[1]` (second byte after skipping sub-command echo). Stores the status as an integer in a QVariantMap and signals completion.

Log: `"Lock Status: <value>"`

---

## 2. DaytonLockStatusWriter -- Write Lock Status (Lock/Unlock)

**Classification: LOCAL-ONLY (USB command to HMI)**

### Protocol

Command structure:
- **Command byte [0]**: selected from table at `0x00BFBAD4` indexed by LockIndex
  - Index 0 (battery lock): `0x32`
  - Index 1 (frame lock): `0x3A`
- **Data byte [1]**: `0x01` (constant, written first)
- **Data byte [2]**: LockDeviceState value (the desired lock state)
- Source file: `daytonlockstatuswriter.cpp`

### sendCommand (requestWriteLockStatus)

```
Packet: [cmd_byte] [0x01] [lock_device_state]
  cmd_byte         = 0x32 for battery lock, 0x3A for frame lock
  sub_cmd          = 0x01
  lock_device_state = the target state enum value
```

### handleMsg

Expects response with `data_length == 0` (ACK only, no payload). On success: `"Lock status was set successfully"`.

### handleNak

On NAK, logs the error code in hex: `"Locks status NAK error code: <hex>"`. Uses the same command byte table for the sub-command echo.

### startEntryPoint

Validates that both `lockIndex` (offset 124) and `lockDeviceState` (offset 125) are not 0xFF before calling requestWriteLockStatus. If either is 0xFF: `"Invalid data for lock/unlock command"`.

---

## 3. DaytonLockStatusCoordinator -- Orchestrate Lock Operations

**Classification: LOCAL-ONLY (orchestrator using LockStatusReader/Writer)**

Manages reading/writing lock status for multiple locks sequentially:
- Maintains a queue of lock indices to process
- Iterates through battery lock (index 0) and frame lock (index 1)
- For reads: checks if status == 18 (0x12) which means "needs inspection"
- For writes: calls through to individual DaytonLockStatusWriter instances
- Error string: `"screen_update_set_battery_lock_status_failed"`

---

## 4. DaytonLockAuthenticationChecker -- Verify Lock Auth State

**Classification: LOCAL-ONLY (uses LockStatusReader + LockStatusWriter internally)**

Source file: `daytonlockauthenticationchecker.cpp`

### Flow

1. `requestLockAuthStatus()` -- starts by triggering a lock status read via the internal LockStatusReader
2. `onReadLockStatusFinished(bool success, QVariant result)`:
   - For **battery lock** (index 0): reads the status value, validates it with `sub_89C750` (checks if status is valid/authenticated), then determines new lock state via `sub_89CDB0` and triggers a lock status write
   - For **frame lock** (index 1): same flow but also checks `sub_894110` with value 65 (0x41) to determine which settings map to use
   - Error strings: `"Invalid battery lock status"`, `"Invalid frame lock status"`, `"invalid_lock_index"`
3. `onWriteLockStatusFinished(bool success)`:
   - On failure with index 0: `"general_blo_not_authenticated"` (battery lock)
   - On failure with index 1: `"general_bil_not_authenticated"` (frame lock)
   - On success: signals completion

### Key Insight

The authentication check is purely a **local USB operation** -- it reads the current lock status, validates it, and writes back. No server calls are involved. The "authentication" here refers to whether the lock device itself reports as authenticated (has a valid key), not server-side auth.

---

## 5. DaytonLockKeyExchangeExecutor -- Key Exchange Flow

**Classification: REQUIRES SERVER (calls /turbo-command-service/api/brose/1.0/can-key-exchange)**

Source file: `daytonlockkeyexchangeexecutor.cpp`

### Flow

1. `requestPerformKeyExchange()` -- starts by triggering a read of the RSA encrypted key (via LockRsaEncKeyReader)
2. `onReadLockRsaEncKeyFinished(bool success, QVariant result)`:
   - If the RSA key was read successfully:
     - Extracts the RSA key string from the result map
     - Builds a **JSON payload** with fields for:
       - Battery lock serial number (from settings, using `dword_E840F0` key)
       - Frame lock serial number (from settings, using `dword_E840A0` key)
       - Lock type identifier (different for index 0 vs index 1, `dword_E844D4` key)
       - Lock-specific identifier (dword_E841D8 for battery, dword_E84414 for frame, using `dword_E840D8` key)
       - RSA encrypted key (using `dword_E841C8` key)
     - **Sends the JSON to the server** via `sub_864450(78, jsonPayload)` -- this is the server API call!
     - Sets a 60-second timeout via `sub_8639C0(60000)`
   - On failure: signals error
3. Server response handler (connected via signal/slot at address `sub_901F90`):
   - The server returns the symmetric key (encrypted with the lock's RSA public key)
   - This is then written to the lock via DaytonLockSymKeyWriter
4. `onWriteSymKeyFinished(bool success)`:
   - On success: triggers DaytonLockAuthenticationChecker to verify the key exchange worked
   - On failure: `"Failed to write sym key"`
5. `onCheckLockAuthenticationFinished(bool success)`:
   - Builds a JSON result with `dword_E841E8` (status type) and `dword_E842F8` (authenticated bool)
   - Stores the result in the appropriate settings map for the lock index
   - Signals completion

### Server API Endpoint

The key exchange uses: `/turbo-command-service/api/brose/1.0/can-key-exchange`

This is a **Brose-specific** CAN key exchange endpoint. The Dayton HMI acts as a bridge between the USB host and the Brose motor/lock system.

---

## 6. DaytonLockRsaEncKeyReader -- Read RSA Public Key from Lock

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonlockrsaenckeyreader.cpp`

### Protocol

Command structure:
- **Command byte [0]**: selected from table at `0x00BFA42C` indexed by LockIndex
  - Index 0 (battery lock): `0x31`
  - Index 1 (frame lock): `0x39`
- **Sub-command byte [1]**: `0x10` (16 decimal -- read RSA key)

```
Packet: [cmd_byte] [0x10]
  cmd_byte = 0x31 for battery lock, 0x39 for frame lock
  sub_cmd  = 0x10
```

### handleMsg

- Validates response length against expected (looked up from settings at `dword_E84868`, threshold value 16)
- Strips the first byte (sub-command echo) from the data
- Converts the remaining bytes to **Base64** string
- Stores the Base64-encoded RSA key in a QVariantMap with key `dword_E84720`
- Signals completion with the result

---

## 7. DaytonLockSymKeyWriter -- Write Symmetric Key to Lock

**Classification: LOCAL-ONLY (USB command to HMI, but key comes from server)**

Source file: `daytonlocksymkeywriter.cpp`

### setLockKey(LockKeyType, QByteArray)

Two key types (LockKeyType enum):
- **Type 1**: Key is encrypted via `sub_907EA0` (the `encrypt` method) before storage
- **Type 2**: Key is stored as-is (raw)

Key length must be exactly **36 bytes** after processing.

### encrypt(QByteArray payload)

The encryption method for the symmetric key:
1. Generates 8 random bytes (nonce/IV) using `QRandomGenerator64`
2. Retrieves the encryption key:
   - If HMI encryption key status < 2: uses a **default key** at `0x00E86760` (all `0xFF` bytes -- effectively no encryption)
   - If HMI encryption key status == 2: reads the HMI encryption key from settings (hex string), converts from hex to bytes
3. Performs **AES-128-CCM** encryption via `sub_80F430`:
   - Input: payload, encryption key, nonce (8 bytes), output: ciphertext + auth tag
4. Concatenates: `nonce + ciphertext + auth_tag`
5. Returns the encrypted blob

### requestLockEncryptionKey (sendCommand)

Command structure:
- **Command byte [0]**: selected from table at `0x00BFBE74` indexed by LockIndex
  - Index 0 (battery lock): `0x32`
  - Index 1 (frame lock): `0x3A`
- **Sub-command byte [1]**: `0x11` (17) for LockKeyType 1, `0x12` (18) for LockKeyType 2
- **Data bytes [2..37]**: the 36-byte key (possibly encrypted)

```
Packet: [cmd_byte] [key_type_subcommand] [36 bytes of key data]
  cmd_byte     = 0x32 for battery lock, 0x3A for frame lock
  key_type_sub = 0x11 (EOL key) or 0x12 (exchange key)
  key_data     = 36 bytes
```

### handleMsg

Expects response with `data_length == 0` (ACK only). On success: `"Handle write lock key response msg"`.

---

## 8. DaytonLockEolModeReader -- Check If Lock Is in EOL Mode

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonlockeolmodereader.cpp`

### Protocol

Command structure:
- **Command byte [0]**: selected from table at `0x00BFA6A4` indexed by LockIndex
  - Index 0 (battery lock): `0x31`
  - Index 1 (frame lock): `0x39`
- **Sub-command byte [1]**: `0x07`

```
Packet: [cmd_byte] [0x07]
  cmd_byte = 0x31 for battery lock, 0x39 for frame lock
  sub_cmd  = 0x07 (read EOL mode)
```

### handleMsg

Expects response with `data_length == 2`. Extracts boolean from `data[1]`:
- `!= 0` means lock IS in EOL mode
- `== 0` means lock is NOT in EOL mode

Log: `"Is EOL mode: <bool>"`

---

## 9. DaytonLockEolKeyInitializer -- Write EOL Manufacturing Key

**Classification: LOCAL-ONLY (USB commands only, keys from app settings)**

Source file: `daytonlockeolkeyinitializer.cpp`

### Flow

1. `requestWriteEol()` -- starts by reading EOL mode via DaytonLockEolModeReader
2. `onReadLockEolModeFinished(bool, QVariant)`:
   - If lock IS in EOL mode: gets the EOL key via `getEolKeyByLockIndex`, sets it as LockKeyType 1 on the SymKeyWriter, then starts the SymKeyWriter
   - If lock is NOT in EOL mode: warns and skips (error strings: `"general_invalid_skip_blo_write_lock_eol_key"` or `"general_invalid_skip_bil_write_lock_eol_key"`)
3. `onWriteSymKeyFinished(bool)`:
   - On success: proceeds to read lock status
   - On failure: `"Failed to write sym key"`
4. `requestLockStatus()` -- triggers DaytonLockStatusReader
5. `onReadLockStatusFinished(bool, QVariant)`:
   - Validates the lock status, determines the correct new status
   - Writes the new lock status via DaytonLockStatusWriter
6. `onWriteLockStatusFinished(bool)`:
   - Records the result (EOL mode, success status) to settings
   - Error strings: `"general_blo_not_authenticated"` / `"general_bil_not_authenticated"`

### getEolKeyByLockIndex(LockIndex)

- For **battery lock** (index 0): reads from `app/bloEolKey` setting (via `sub_8081C0`). If empty, generates a default key via `sub_903D60`
- For **frame lock** (index 1): reads from `app/bilEolKey` setting (via `sub_8081A0`). If empty, generates a default key via `sub_903D60`
- The key string is converted from hex to bytes via `QByteArray::fromHex`

### Key Insight

EOL keys are stored in the app's settings (`app/bloEolKey`, `app/bilEolKey`). These are **manufacturing keys** set during end-of-line production. This is a factory-only operation -- the lock must be in EOL mode.

---

## 10. DaytonLockEolKeyCoordinator -- Coordinate EOL Key Writes

**Classification: LOCAL-ONLY (orchestrator)**

Source file: `daytonlockeolkeycoordinator.cpp`

Coordinates writing EOL keys to multiple locks sequentially. Iterates through available locks and calls DaytonLockEolKeyInitializer for each.

---

## 11. DaytonLocksKeyExchangeCoordinator -- Coordinate Key Exchange

**Classification: REQUIRES SERVER (orchestrates KeyExchangeExecutor which calls server)**

Source file: `daytonlockskeyexchangecoordinator.cpp`

Coordinates key exchange for multiple locks. Iterates through locks and calls DaytonLockKeyExchangeExecutor for each. The executor makes the server call.

---

## 12. DaytonLockScanner -- Read Lock Device Info

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonlockscanner.cpp`

### Protocol

Command structure:
- **Command byte [0]**: selected from table at `0x00BFB004` indexed by LockIndex
  - Index 0 (battery lock): `0x31`
  - Index 1 (frame lock): `0x39`
- **Sub-command byte [1]**: LockInfo enum value

### LockInfo Enum Values

From handleMsg analysis:
- Value 2 (firmware version): Reads 3 bytes as `major.minor.patch` version. Stores at the lock info struct.
- Value 3 (serial number / component type): Reads UTF-8 string, strips spaces, converts to uppercase. Stores as "component type".

### handleMsg

- Validates response length against expected (from settings map at `dword_E859A8`)
- Firmware version (sub_cmd 2): extracts 3 bytes for version, checks for 0.0.0 (no lock present)
- Serial/type (sub_cmd 3): extracts UTF-8 string

---

## 13. DaytonLockSettingsReader -- Read Lock Settings

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonlocksettingsreader.cpp`

Similar to DaytonLockScanner but reads lock settings (HW version, SN, firmware, production date). Uses the same command byte pattern with different sub-commands.

---

## 14. DaytonHmiLockReader -- Read HMI Bike Lock State

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmilockreader.cpp`

### Protocol

```
Packet: [0x20] [0x1B]
  cmd_byte = 0x20 (HMI command prefix)
  sub_cmd  = 0x1B (27 -- read bike lock)
```

### handleHmiBikeLockResponse

Expects response with `data[0] == 0x1B` (echo) and `data_length == 2`.
- `data[1] == 1` means HMI is locked (`isHmiLocked = true`)
- `data[1] != 1` means HMI is unlocked (`isHmiLocked = false`)

Log: `"Is hmi locked: <bool>"`

---

## 15. DaytonHmiActivationFlagWriter -- Read/Write Activation Flag

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmiactivationflagwriter.cpp`

### Protocol

**Read activation flag:**
```
Packet: [0x01] [0x0D]
  cmd_byte = 0x01 (HMI info command)
  sub_cmd  = 0x0D (13 -- activation flag)
```

**Write activation flag:**
```
Packet: [0x08] [0x0D] [activation_value]
  cmd_byte         = 0x08 (HMI write command)
  sub_cmd          = 0x0D (13 -- activation flag)
  activation_value = the flag byte to write
```

### handleReadActivationFlagMsg

Expects response with `data_length == 2`. Reads `data[1]` and compares with the desired activation value (stored at offset 116). If already matching: `"Flag already set"`, signals success. Otherwise proceeds to write.

### handleWriteActivationFlagMsg

Expects response with `data_length == 0` (ACK). On success: `"Completed"`.

### startEntryPoint

Sets internal state to "read" phase (offset 117 = 0), then calls requestReadActivationFlag.

---

## 16. DaytonHmiBikeActivationWriter -- Write Bike Activation

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmibikeactivationwriter.cpp`

### Protocol

```
Packet: [0x08] [0x06] [constant_data...] [activation_data...]
  cmd_byte = 0x08 (HMI write command)
  sub_cmd  = 0x06 (bike activation)
  data     = includes deadline timestamp bytes and activation values
```

### startEntryPoint

- First checks if HMI firmware supports bike activation (`sub_894110` with value 40/0x28)
- If not supported: `"HMI firmware doesn't support bike activation"`, returns success
- Builds the packet with:
  - Constant prefix from `unk_C019B0`
  - Activation value from offset 124 (this + 124)
  - 4 deadline bytes from offsets 136-139
  - Log: `"Write bike activation deadline <value>"`

### handleMsg

Expects response with `data_length == 0` (ACK). On success:
- Stores activation result as QVariantMap with multiple fields (`dword_E8E3DC`, `dword_E8E3C8`, `dword_E8E3D8`, `dword_E8E3D0`)
- Clears the activation state (sets values to 0)

---

## 17. DaytonHmiGen2EncryptionKeyReader -- Read Gen2 Encryption Key

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmigen2encryptionkeyreader.cpp`

### Protocol

```
Packet: [0x0D] [0xA5]
  cmd_byte = 0x0D (13)
  sub_cmd  = 0xA5 (165 / -91 signed)
```

Note: `0xA5` = 165 decimal, stored as `-91` in signed byte representation.

---

## 18. DaytonHmiGen2EncryptionKeyLocker -- Lock Gen2 Encryption Key

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmigen2encryptionkeylocker.cpp`

### Protocol

```
Packet: [0x0D] [0xAA]
  cmd_byte = 0x0D (13)
  sub_cmd  = 0xAA (170 / -86 signed)
```

---

## 19. DaytonHmiGen3AndGen4EncryptionKeyStatus -- Read Gen3/4 Key Status

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmigen3andgen4encryptionkeystatus.cpp`

### Protocol

```
Packet: [0xF0] (no sub-command, just the command byte with no additional data)
  cmd_byte = 0xF0 (240 / -16 signed)
```

### handleMsg

Expects response with `data_length == 8`. Parses:
- First 4 bytes: some identifier (stored as number string)
- Bytes 4-6: version as `major.minor.patch` (formatted as `"%1.%2.%3"`)
- Byte 7: key status value

Key status values:
- `2` = key is locked (encryption key is set and locked)
- Other = key not yet locked (needs to read the key first)

---

## 20. DaytonHmiGen3AndGen4EncryptionKeyReader -- Read Gen3/4 Key

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmigen3andgen4encryptionkeyreader.cpp`

### Protocol

```
Packet: [0xF1] [0xA2]
  cmd_byte = 0xF1 (241 / -15 signed)
  sub_cmd  = 0xA2 (162 / -94 signed)
```

### startEntryPoint

Clears stored encryption key, sets encrypted flag to 0, then starts by reading key status (via Gen3AndGen4EncryptionKeyStatus).

### onReadEncryptionStatusFinished

- If key status == 2: key is already locked, sets flag to 1 (isEncryptionKeyLocked = true), signals done
- Otherwise: proceeds to read the actual key via requestReadEncryptionKey

---

## 21. DaytonHmiGen3AndGen4EncryptionKeyLocker -- Lock Gen3/4 Key

**Classification: LOCAL-ONLY (USB command to HMI)**

Source file: `daytonhmigen3andgen4encryptionkeylocker.cpp`

### Protocol

```
Packet: [0xF1] [0xA3]
  cmd_byte = 0xF1 (241 / -15 signed)
  sub_cmd  = 0xA3 (163 / -93 signed)
```

---

## 22. DaytonEncryption -- Orchestrate Encryption Key Operations

**Classification: LOCAL-ONLY (orchestrator)**

Source file: `daytonencryption.cpp`

### onRequestLockEncryptionKey

Routes to the appropriate encryption key reader/locker based on HMI generation:
- Generation 1: uses `this + 5` (Gen2 reader/locker)
- Generation 2 or 3: uses `this + 6` (Gen3AndGen4 reader/locker)

---

## Server API Endpoints Summary

| Endpoint | Used By | Purpose |
|----------|---------|---------|
| `/turbo-command-service/api/brose/1.0/can-key-exchange` | DaytonLockKeyExchangeExecutor | Exchange symmetric keys with lock via server |
| `/keystore-service/v1/keystores` | EncryptionKeyReporter | Upload/report encryption keys to server |
| `/keystore-service/v2/keystores` | EncryptionKeyReporter | V2 keystore API |
| `/keystore-service/v1/locks` | LockSettingsReporter | Report lock settings to server |
| `/rest/auth/login` | UserManager | Authentication |
| `/rest/auth/refresh` | UserManager | Token refresh |
| `/rest/auth/reconfirm` | UserManager | Re-confirm auth |
| `/auth-service/uaa/oauth/token` | UserManager | OAuth token |
| `/auth-service/uaa/users/roles` | UserManager | User roles |

---

## Server vs Local Classification Summary

### LOCAL-ONLY Operations (can be reimplemented without server)

| Operation | Class | Command |
|-----------|-------|---------|
| Read lock status | DaytonLockStatusReader | `[0x31/0x39] [0x01]` |
| Write lock status | DaytonLockStatusWriter | `[0x32/0x3A] [0x01] [state]` |
| Check lock auth state | DaytonLockAuthenticationChecker | Uses Reader+Writer |
| Read RSA key from lock | DaytonLockRsaEncKeyReader | `[0x31/0x39] [0x10]` |
| Write symmetric key | DaytonLockSymKeyWriter | `[0x32/0x3A] [0x11/0x12] [36 bytes]` |
| Read EOL mode | DaytonLockEolModeReader | `[0x31/0x39] [0x07]` |
| Write EOL key | DaytonLockEolKeyInitializer | Uses EolModeReader+SymKeyWriter+StatusReader+StatusWriter |
| Read lock info | DaytonLockScanner | `[0x31/0x39] [info_type]` |
| Read lock settings | DaytonLockSettingsReader | `[0x31/0x39] [info_type]` |
| Read HMI bike lock | DaytonHmiLockReader | `[0x20] [0x1B]` |
| Read/write activation flag | DaytonHmiActivationFlagWriter | `[0x01] [0x0D]` / `[0x08] [0x0D] [val]` |
| Write bike activation | DaytonHmiBikeActivationWriter | `[0x08] [0x06] [data...]` |
| Read Gen2 encryption key | DaytonHmiGen2EncryptionKeyReader | `[0x0D] [0xA5]` |
| Lock Gen2 encryption key | DaytonHmiGen2EncryptionKeyLocker | `[0x0D] [0xAA]` |
| Read Gen3/4 key status | DaytonHmiGen3AndGen4EncryptionKeyStatus | `[0xF0]` |
| Read Gen3/4 encryption key | DaytonHmiGen3AndGen4EncryptionKeyReader | `[0xF1] [0xA2]` |
| Lock Gen3/4 encryption key | DaytonHmiGen3AndGen4EncryptionKeyLocker | `[0xF1] [0xA3]` |

### SERVER-REQUIRED Operations

| Operation | Class | Server Endpoint |
|-----------|-------|-----------------|
| Key exchange (get symmetric key) | DaytonLockKeyExchangeExecutor | `/turbo-command-service/api/brose/1.0/can-key-exchange` |
| Report encryption keys | EncryptionKeyReporter | `/keystore-service/v1/keystores` |
| Report lock settings | LockSettingsReporter | `/keystore-service/v1/locks` |

---

## Command Byte Summary Table

| Class | Lock Index | Cmd Read | Cmd Write | Sub-commands |
|-------|-----------|----------|-----------|-------------|
| LockStatus | BLO (0) | 0x31 | 0x32 | 0x01 (status) |
| LockStatus | BIL (1) | 0x39 | 0x3A | 0x01 (status) |
| LockRsaEncKey | BLO (0) | 0x31 | -- | 0x10 (RSA key) |
| LockRsaEncKey | BIL (1) | 0x39 | -- | 0x10 (RSA key) |
| LockSymKey | BLO (0) | -- | 0x32 | 0x11 (EOL key), 0x12 (exchange key) |
| LockSymKey | BIL (1) | -- | 0x3A | 0x11 (EOL key), 0x12 (exchange key) |
| LockEolMode | BLO (0) | 0x31 | -- | 0x07 (EOL mode) |
| LockEolMode | BIL (1) | 0x39 | -- | 0x07 (EOL mode) |
| LockScanner | BLO (0) | 0x31 | -- | 0x02 (FW ver), 0x03 (serial) |
| LockScanner | BIL (1) | 0x39 | -- | 0x02 (FW ver), 0x03 (serial) |
| HmiLockReader | -- | 0x20 | -- | 0x1B (bike lock state) |
| HmiActivation | -- | 0x01 / 0x08 | 0x08 | 0x0D (activation flag) |
| HmiBikeActivation | -- | -- | 0x08 | 0x06 (bike activation) |
| Gen2 EncKey | -- | 0x0D | 0x0D | 0xA5 (read), 0xAA (lock) |
| Gen3/4 EncKey | -- | 0xF0 / 0xF1 | 0xF1 | 0xA2 (read), 0xA3 (lock) |
| Gen3/4 Status | -- | 0xF0 | -- | (no sub-cmd) |

---

## Key Exchange Flow (Complete)

```
1. DaytonLocksKeyExchangeCoordinator
   └── for each lock (BLO, BIL):
       2. DaytonLockKeyExchangeExecutor.requestPerformKeyExchange()
          └── 3. DaytonLockRsaEncKeyReader.requestReadLockRsaEncKey()
                  USB: [0x31/0x39] [0x10]
                  Response: RSA public key (Base64 encoded)
              4. onReadLockRsaEncKeyFinished()
                  Build JSON: {serialNo, lockType, lockId, rsaKey}
                  POST to server: /turbo-command-service/api/brose/1.0/can-key-exchange
                  (60 second timeout)
              5. Server responds with encrypted symmetric key
              6. DaytonLockSymKeyWriter.setLockKey(type=2, key)
                  USB: [0x32/0x3A] [0x12] [36 bytes of key]
              7. onWriteSymKeyFinished()
                  └── DaytonLockAuthenticationChecker.requestLockAuthStatus()
                      USB: [0x31/0x39] [0x01] → read status
                      USB: [0x32/0x3A] [0x01] [new_state] → write status
              8. onCheckLockAuthenticationFinished()
                  Store auth result in settings
```

---

## EOL Key Initialization Flow (Complete)

```
1. DaytonLockEolKeyCoordinator
   └── for each lock (BLO, BIL):
       2. DaytonLockEolKeyInitializer.requestWriteEol()
          └── 3. DaytonLockEolModeReader.requestReadEolMode()
                  USB: [0x31/0x39] [0x07]
                  Response: is_eol_mode (bool)
              4. onReadLockEolModeFinished()
                  If NOT in EOL mode → skip with warning
                  If in EOL mode:
                    Get EOL key from settings (app/bloEolKey or app/bilEolKey)
                    DaytonLockSymKeyWriter.setLockKey(type=1, eol_key)
                    USB: [0x32/0x3A] [0x11] [36 bytes of EOL key]
              5. onWriteSymKeyFinished()
                  └── DaytonLockStatusReader.requestReadLockStatus()
                      USB: [0x31/0x39] [0x01]
              6. onReadLockStatusFinished()
                  Validate status, determine new state
                  DaytonLockStatusWriter.requestWriteLockStatus()
                  USB: [0x32/0x3A] [0x01] [new_state]
              7. onWriteLockStatusFinished()
                  Store result in settings
```

---

## Encryption Details

### AES-128-CCM (used by DaytonLockSymKeyWriter::encrypt)

- Algorithm: AES-128-CCM (Counter with CBC-MAC)
- Nonce: 8 random bytes
- Key source:
  - If HMI encryption key status < 2: default key (all 0xFF = no real encryption)
  - If HMI encryption key status == 2: actual HMI encryption key (hex-decoded from settings)
- Output format: `[8-byte nonce] [ciphertext] [auth_tag]`
- Used when writing LockKeyType 1 (EOL key) to encrypt the key before sending to the lock

### CryptManager (common utility)

Available encryption methods:
- `encryptRsa` / `decryptRsa` -- RSA public/private key operations
- `encryptAes128` / `decryptAes128` -- AES-128 (mode unspecified)
- `encryptAes128Ctr` / `decryptAes128Ctr` -- AES-128-CTR
- `encryptAes128Ccm` / `decryptAes128Ccm` -- AES-128-CCM

Source: `turbo-studio/shared/src/common/cryptmanager.cpp`

---

## Settings Keys

| Setting Path | Purpose |
|-------------|---------|
| `app/bloEolKey` | Battery lock EOL manufacturing key (hex string) |
| `app/bilEolKey` | Frame lock EOL manufacturing key (hex string) |
| `app/sendHmiEncryptionKeyLockCommand` | Whether to send encryption key lock command |
| `app/writeLockStatusRetriesCount` | Number of retries for lock status write |
| `app/writeLockStatusTimeoutBetweenRetries` | Timeout between retries (ms) |
| `app/eolStationEnabled` | Whether EOL station mode is enabled |
| `app/latestEolStationSelected` | Last selected EOL station |

---

## What "Activation" Means

There are two separate activation concepts:

1. **Activation Flag** (DaytonHmiActivationFlagWriter): A single byte flag stored on the HMI. Read via sub-command 0x0D on command 0x01, written via sub-command 0x0D on command 0x08. This is a simple flag that indicates whether the bike has been "activated" (registered/provisioned). Purely local operation.

2. **Bike Activation** (DaytonHmiBikeActivationWriter): A more complex write that includes activation status, deadline timestamp, and other data. Written via sub-command 0x06 on command 0x08. Also purely local, but the activation status and deadline data likely originate from the server (via BikeActivationRecords / BikeActivationInfoSource classes which fetch from server). The write itself is local.

### BikeActivationPrecond (Preconditions)

From the precondition class, bike activation requires:
- `isFeatureAvailable` -- firmware supports it
- `isBikeUpToDate` -- firmware is current
- `isHandoverProcessCreated` -- dealer handover process started
- `isHandoverProcessDone` -- dealer handover process completed
- `isBikeRegistered` -- bike is registered in the system

These preconditions are checked via server APIs (BikeActivationRecords fetches from server). The actual activation write to the HMI is local.

---

## What "EOL Key" Is

**EOL = End-of-Line** (manufacturing term). The EOL key is a cryptographic key written to the lock during factory production. It is:

1. A **36-byte symmetric key** stored in the app settings (`app/bloEolKey` / `app/bilEolKey`)
2. Written to the lock via sub-command `0x11` (LockKeyType 1 = EOL key)
3. Only writable when the lock is in **EOL mode** (factory mode, checked via sub-command `0x07`)
4. After writing, the lock status is read and updated to reflect the new authenticated state

This is a **factory provisioning operation**, not something a normal user would do. The lock must be in EOL mode (fresh from factory) to accept an EOL key.

---

## Server Reporting (Post-operation)

After lock operations complete, results are reported to the server:

- **EncryptionKeyReporter**: Reports encryption key operations to `/keystore-service/v1/keystores`
  - Source: `servermanager/reports/encryptionkeyreporter.cpp`
- **LockSettingsReporter**: Reports lock settings to `/keystore-service/v1/locks`
  - Source: `servermanager/reports/locksettingsreporter.cpp`
- **ReportsManager.sendEolBikeSettingsReport**: Reports EOL settings
- **ReportsManager.sendEncryptionKeyReport**: Reports encryption key changes
- **ReportsManager.sendLockSettingsReport**: Reports lock settings changes
- **ReportsManager.sendEOLProductionProcessReport**: Reports EOL production process

These are all **one-way reports** (fire-and-forget uploads to server). The actual lock operations do not depend on these reports succeeding.
