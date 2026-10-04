# System Status, Feature Detection, and Auxiliary Readers

## Overview

This document covers the Dayton protocol classes responsible for system status queries,
feature capability detection, protocol version negotiation, fast bike detection,
device-specific info retrieval, and the secondary HMI readers (extended settings,
additional info, component logs, CAN bus scanning).

All classes share a common pattern:
1. Check if a feature is supported via `DaytonDeviceFeatures::isFeatureSupported(featureId)`
2. Build a command payload: `[cmd_byte, sub_id, ...]`
3. Send via the DaytonTransport layer (DLE STX framing over 64-byte HID reports)
4. Handle the response in `handleMsg()` or a callback

**Source files** (from debug strings in binary):
- `turbo-studio/shared/src/bikemanager/daytondevicefeatures.cpp`
- `turbo-studio/shared/src/bikemanager/daytonsystemstatusreader.cpp`
- `turbo-studio/shared/src/bikemanager/daytonfastbikedetector.cpp`
- `turbo-studio/shared/src/bikemanager/daytonprotocolversionreader.cpp`
- `turbo-studio/shared/src/bikemanager/daytondevicespecificinfogetter.cpp`
- `turbo-studio/shared/src/bikemanager/daytonhmiextendedsettingsreader.cpp`
- `turbo-studio/shared/src/bikemanager/daytonhmiadditionalinforeader.cpp`
- `turbo-studio/shared/src/bikemanager/daytonhmicomponentlogreader.cpp`
- `turbo-studio/shared/src/bikemanager/daytonhmicanscanner.cpp`
- `turbo-studio/shared/src/bikemanager/daytonhmicansettingsreader.cpp`

---

## DaytonDeviceFeatures -- Feature Detection

### Feature Enum (Complete, 67 values)

The Feature enum is a Qt Q_ENUM registered in the meta-object system. Each feature ID
maps to a capability that the connected HMI/bike may or may not support. The
`isFeatureSupported(featureId)` method checks a per-feature minimum protocol version
against the device's actual protocol version.

| ID | Hex  | Name                        | Used in Code | Description |
|----|------|-----------------------------|:---:|-------------|
|  0 | 0x00 | Invalid                     |  -  | Sentinel / invalid value |
|  1 | 0x01 | ErrorMask                   | YES | Error mask bitmask support |
|  2 | 0x02 | MotorParamsErrorCodes       | YES | Motor parameter error codes |
|  3 | 0x03 | MotorSpeedLimit             | YES | Motor speed limit reading |
|  4 | 0x04 | MotorExistFlag              | YES | Motor existence detection |
|  5 | 0x05 | MotorCrc                    | YES | Motor CRC verification |
|  6 | 0x06 | Tune                        | YES | Tune/ride mode configuration |
|  7 | 0x07 | GearRatio                   | YES | Gear ratio settings |
|  8 | 0x08 | GearRatioPlw                |  -  | Gear ratio PLW variant |
|  9 | 0x09 | BikeDomain                  | YES | Bike domain / encryption |
| 10 | 0x0A | EncryptionKey               | YES | Encryption key support |
| 11 | 0x0B | MotorCalibration            | YES | Motor calibration data |
| 12 | 0x0C | GearRatioEnable             |  -  | Gear ratio enable flag |
| 13 | 0x0D | MotorDriveMode              | YES | Drive mode switching |
| 14 | 0x0E | AutoTimeZone                | YES | Auto timezone support |
| 15 | 0x0F | EventLog                    | YES | Event log read/write |
| 16 | 0x10 | Activation                  | YES | Bike activation flag |
| 17 | 0x11 | ExtendedBatteryErrorMask    | YES | Extended battery error bitmask |
| 18 | 0x12 | HmiBikeEventsMask           | YES | HMI bike events bitmask |
| 19 | 0x13 | ExtendedHmiBikeEventsMask   | YES | Extended HMI bike events |
| 20 | 0x14 | GearShifterErrorMask        | YES | Gear shifter error bitmask |
| 21 | 0x15 | RadarErrorMask              | YES | Radar error bitmask |
| 22 | 0x16 | GearShifterStatusMask       | YES | Gear shifter status bitmask |
| 23 | 0x17 | SystemStatus                | YES | System status bitmask queries |
| 24 | 0x18 | EnvioloHubCalibrationStatus | YES | Enviolo hub calibration |
| 25 | 0x19 | HMILock                     | YES | HMI bike lock support |
| 26 | 0x1A | MotorParamsVersion          | YES | Motor parameters version |
| 27 | 0x1B | RadarInfo                   | YES | Radar information |
| 28 | 0x1C | MotorInBootloader           | YES | Motor bootloader detection |
| 29 | 0x1D | HmiInternalBatteryVoltage   | YES | HMI internal battery voltage |
| 30 | 0x1E | TorqueSensor                |  -  | Torque sensor data |
| 31 | 0x1F | MotorLimpModeStatus         | YES | Motor limp mode status (fast bike detection) |
| 32 | 0x20 | HmiFirmwarePatchNumber      | YES | HMI firmware patch number |
| 33 | 0x21 | BatteryChargeLimit          | YES | Battery charge limit |
| 34 | 0x22 | ArteryTorqueSensor          |  -  | Artery torque sensor |
| 35 | 0x23 | BatteryPollBMS              |  -  | Battery poll BMS |
| 36 | 0x24 | PanasonicPollBMS            | YES | Panasonic BMS polling |
| 37 | 0x25 | TorqueSensorSerialNumber    | YES | Torque sensor serial number |
| 38 | 0x26 | PLWWarranty                 | YES | PLW warranty info |
| 39 | 0x27 | HmiServiceActivity          | YES | Service activity read/write |
| 40 | 0x28 | BikeActivation              | YES | Bike activation (v2) |
| 41 | 0x29 | BaudRate                    | YES | CAN bus baud rate |
| 42 | 0x2A | CanAuthKey                  | YES | CAN authentication key |
| 43 | 0x2B | MasterKeyId                 | YES | Master key ID (big-endian) |
| 44 | 0x2C | ChinaBeeper                 | YES | China beeper flag |
| 45 | 0x2D | MotorInfo                   | YES | Motor info read |
| 46 | 0x2E | ExtendedMotorInfo           | YES | Extended motor info |
| 47 | 0x2F | MotorInfoReleaseTag         | YES | Motor info release tag |
| 48 | 0x30 | UserSetMaxSpeed             | YES | User-set max speed |
| 49 | 0x31 | LittleEndianMasterKeyId     | YES | Master key ID (little-endian) |
| 50 | 0x32 | ComponentLog                | YES | Component log read |
| 51 | 0x33 | BatteryFullCapacity         | YES | Battery full capacity |
| 52 | 0x34 | HmiFirmwareCanVersion       | YES | HMI firmware CAN version |
| 53 | 0x35 | BatteryPF2Mask              | YES | Battery PF2 bitmask |
| 54 | 0x36 | BatteryChargingStatus       | YES | Battery charging status |
| 55 | 0x37 | LockInfo                    | YES | Lock info read |
| 56 | 0x38 | RemoteInfo                  | YES | Remote info read |
| 57 | 0x39 | HmiDateCode                 | YES | HMI date code |
| 58 | 0x3A | EnvioloInfo                 | YES | Enviolo info |
| 59 | 0x3B | SmartJunctionBoxInfo        | YES | Smart junction box info |
| 60 | 0x3C | SecondaryMaxSpeedLimit      | YES | Secondary max speed limit |
| 61 | 0x3D | SecondaryMaxSpeedDefault    | YES | Secondary max speed default |
| 62 | 0x3E | ExtendedLockSN              | YES | Extended lock serial number |
| 63 | 0x3F | ComponentChange             | YES | Component change detection |
| 64 | 0x40 | ExtendedEnvioloInfo         | YES | Extended Enviolo info |
| 65 | 0x41 | GenericLockStatus           | YES | Generic lock status |
| 66 | 0x42 | RadarAvailableStatus        | YES | Radar available status |

### isFeatureSupported() Logic

```
isFeatureSupported(featureId):
    // Look up minimum protocol version for this feature from a QMap
    minVersion = featureVersionMap.find(protocolVersionField, featureId)
    if minVersion == 0xFF:
        // Feature not in map - special case for feature 10 (EncryptionKey)
        if featureId == 10:
            log("info")  // silently report
        else:
            log("Feature: <id> false (invalid protocol version) for <deviceId>")
        return false
    
    // Compare device's actual protocol version against minimum
    supported = (device.protocolVersion >= minVersion)
    log("Feature: <id> <supported> for <deviceId>")
    return supported
```

Key fields in the DaytonDeviceFeatures object:
- `this[2]` -> pointer to protocol version byte
- `this[3]` -> device ID (integer)
- `this[5]` -> QMap of feature->minProtocolVersion (loaded from config)

### getMinProtocolVersion()

Looks up a `QMap<QString, int>` to find the minimum protocol version for a feature
identified by a `QStringView`. Returns the value cast to `uint8_t`, or `0xFF` if the
feature is not in the map or the value exceeds 255.

---

## DaytonProtocolVersionReader

Reads the BLE and USB protocol version from the HMI.

### Protocol

**Request:**
- Command: `0x01` (Read HMI Info)
- Sub-ID: `0x0A` (10 = protocol version)
- Payload: `[0x01, 0x0A]`

**Response:**
- Expected length: 3 bytes total
- Byte 0: sub-ID echo (0x0A)
- Byte 1: BLE protocol version
- Byte 2: USB protocol version

### startEntryPoint()

```
startEntryPoint():
    protocolVersion = {0, 0}   // reset
    requestHmiInfo(10)         // sub-ID 0x0A
```

### handleMsg()

```
handleMsg(msg):
    // Detach payload from shared data
    if msg.data[0] == 10:   // sub-ID check
        if msg.length == 3:
            protocolVersion.ble = msg.data[1]
            protocolVersion.usb = msg.data[2]
            log("BLE Protocol: <hex>, USB Protocol: <hex>")
            onFinished(success=true)
        else:
            error("general_protocol_error")
            onFinished(success=false)
    else:
        onFinished(success=false)
```

### Implementation Notes

The protocol version is critical because it gates all other feature checks.
The USB protocol version (byte 2) is what `isFeatureSupported()` compares against.
This must be the first query after connection.

---

## DaytonSystemStatusReader

Reads a system status bitmask from the HMI and polls until specific bits are set.

### RequestStatus Enum (Bitmask Flags)

| Bit | Value | Name                   |
|-----|-------|------------------------|
|  0  | 0x01  | Unknown                |
|  1  | 0x02  | BikeSnNotMatched       |
|  2  | 0x04  | MotorExist             |
|  3  | 0x08  | MotorInfoAvailable     |
|  4  | 0x10  | BatteryInfoAvailable   |
|  5  | 0x20  | FastBikeDetected       |
|  6  | 0x40  | MotorInBootloader      |
|  7  | 0x80  | RadarInfoAvailable     |
|  8  | 0x100 | BatteryChargingNow     |

### Protocol

**Request:**
- Requires feature 23 (SystemStatus) to be supported
- Command: Uses `DaytonRequest` with sub-ID `0x09` (system status query)
- The request is sent through the DaytonReply/DaytonRequest system which wraps
  cmd 0x01 with sub-ID 9

**Response:**
- Variable-length byte array representing a little-endian bitmask
- Bytes are assembled into a 32-bit integer: `status |= byte[i] << (i * 8)`

### start() Logic

```
start(requestCount, requestedFlag):
    log("System status request: <flag>")
    if !isFeatureSupported(23):   // SystemStatus
        onFinished(false)
        return
    
    this.maxRequests = requestCount
    this.requestedFlag = requestedFlag  // stored at this[12]
    this.currentRequest = 0
    
    // Connect onDaytonRequestFinished callback
    // Start timer with 0ms delay (immediate)
    timer.start(0)
```

### onDaytonRequestFinished()

```
onDaytonRequestFinished(reply):
    log("System status request finished")
    if reply.hasError():
        // handle error
    else:
        data = reply.getData()   // QByteArray
        if data.size() > 0:
            // Assemble bitmask from bytes (little-endian)
            status = 0
            for i in range(data.size()):
                status |= data[i] << (i * 8)
            
            log("System status bit mask: <binary>")
            
            if (status & requestedFlag) == 0:
                // Flag not yet set, retry after 100ms
                timer.start(100)
                return
            else:
                success = true
        else:
            success = false
    
    disconnect()
    timer.stop()
    onFinished(success)
```

The lambda in the constructor increments a request counter and sends a new DaytonRequest
with sub-ID 9 each cycle. If `maxRequests` is exceeded without the requested flag being
set, it logs "Flag not set" with the RequestStatus name and finishes with failure.

---

## DaytonFastBikeDetector

Detects whether a bike is a "fast bike" (e.g., S-Pedelec / speed pedelec) by checking
the motor's limp mode status.

### Protocol

**Step 1: Check feature support and read system status**
```
startEntryPoint():
    this.isFastBike = false
    if !isFeatureSupported(31):   // MotorLimpModeStatus
        log("limp mode not supported")
        onFinished(success=true)  // not an error, just not supported
        return
    
    // Connect to SystemStatusReader's finished signal
    // Request system status with flag 0x10 (FastBikeDetected), max 1 attempt
    systemStatusReader.start(1, 0x10)
```

**Step 2: On system status result, read motor limp mode**
```
onRequestFastBikeFinished(success):
    disconnect(systemStatusReader)
    if success:
        requestReadMotorLimpMode()   // proceed to motor query
    else:
        log("Fast bike not detected")
        onFinished(success=true)     // not an error
```

**Step 3: Read motor limp mode**
```
requestReadMotorLimpMode():
    log("Read motor limp mode")
    payload = QByteArray()
    payload[0] = 0x20     // sub-ID 32 = cmd byte for motor read (0x20)
    payload.append(0x17)  // append 0x17 (23) as the motor info sub-ID
    
    // Send as READ_MOTOR_INFO (cmd 0x02) with sub-ID 0x17
    // The 0x20 byte is the DaytonMessage cmd byte
    // Actually: payload[0] = 32 (0x20), then append 23 (0x17)
    // This creates: [0x20, 0x17] sent through the transport
    send(payload)  // via transport->sendCommand()
```

Wait -- re-examining the decompiled code more carefully:

```c
v18[0] = 32;    // cmd byte = 0x20 (this is the DaytonMessage command)
v19 = 1;        // payload length = 1
// ...
*(payloadEnd) = 23;  // append sub-ID 0x17 to data
```

So the actual wire format is:
- Command: `0x02` (Read Motor Info) -- but sent through DaytonTransport
- The `0x20` might be the internal message type identifier
- Sub-ID `0x17` (23) is appended as the motor info parameter

**Step 4: Handle motor response**
```
handleMsg(msg):
    log("Handle Limp Mode Reader Msg")
    if msg.cmd == 2:   // READ_MOTOR_INFO response (cmd word == 2)
        // Detach and read first payload byte
        limpModeStatus = msg.data[1]   // byte after sub-ID
        log("Limp mode status: <hex>")
        this.isFastBike = true         // byte at offset 129
        onHandleResponse(true, QVariant())
    else:
        error("general_protocol_error")
        onHandleResponse(false, QVariant())
```

### Implementation Notes

The FastBikeDetector does NOT compare against a specific speed threshold in software.
Instead, it relies on:
1. The system status bit 0x10 (`FastBikeDetected`) being set by the HMI
2. The motor limp mode status byte from sub-ID 0x17

The HMI firmware itself determines what constitutes a "fast bike" (typically > 25 km/h
or > 28 mph assist limit). The Turbo Studio app just reads the flag.

---

## DaytonDeviceSpecificInfoGetter

Reads device-specific information for a given component type (HMI, motor, battery, etc.).

### Device Type Values

The device type is stored at `this[28]`. Value 18 is the "unset" sentinel.

### Protocol

**Request:**
```
requestCompSpecificInfo():
    log("Device type: <type>")
    if deviceType == 18:
        warn("Set device type first")
        onFinished(false)
        return
    
    payload = QByteArray()
    payload[0] = 7          // sub-ID 7 = device-specific info request
    payload.append(deviceType)  // append the component type byte
    
    // Sent as cmd 0x01 (Read HMI Info) with sub-ID 7 + device type
    send(payload)
```

**Response:**
```
handleMsg(msg):
    log("Handle Specific Info")
    // Store response metadata
    this.cmdByte = msg.cmdByte
    this.responseLength = msg.length
    this.responseData = msg.data  // QByteArray with device-specific payload
    onFinished(true)
    this.deviceType = 18   // reset to unset
```

**NAK handling:**
```
handleNak(errorCode):
    log("Specific info getter NAK error code: <hex>")
    // Reset command tracking
    onFinished(false)
```

---

## DaytonHmiAdditionalInfoReader

Reads additional HMI information by iterating through a list of HmiInfo sub-IDs.

### Protocol

**Entry Point:**
```
startEntryPoint():
    log("Read Hmi Additional Info Entry Point")
    // Clear the info queue
    // Reset read buffers
    
    // Build queue of sub-IDs to read based on feature support:
    if isFeatureSupported(25):   // HMILock
        queue.append(0)          // read lock info
    if isFeatureSupported(39):   // HmiServiceActivity
        queue.append(1)          // read service activity
    if isFeatureSupported(42):   // CanAuthKey -> MasterKeyId
        queue.append(2)          // read master key ID
    
    requestReadNextHmiInfo()
```

**Iteration:**
```
requestReadNextHmiInfo():
    if queue.isEmpty():
        log("Finished reading all info")
        onFinished(true)
        return
    
    infoType = queue.dequeue()   // pop first byte
    log("Hmi Info: <type>")
    
    if infoType == 0:
        readHmiLockInfo()        // uses this.lockReader
    elif infoType == 1:
        readServiceActivity()    // uses this.serviceActivityReader
    elif infoType == 2:
        readMasterKeyId()        // uses this.masterKeyReader
    else:
        error("HMI info not valid")
        onFinished(false)
```

The sub-reader objects (lockReader, serviceActivityReader, masterKeyReader) are stored
at `this[32]`, `this[33]` etc.

---

## DaytonHmiExtendedSettingsReader

Reads extended HMI settings, iterating through a queue of info types.

### Protocol

**Entry Point:**
```
startEntryPoint():
    log("Read Hmi Extended Settings Info Entry Point")
    // Clear queue, reset read state
    
    if isFeatureSupported(50):   // ComponentLog (actually BatteryFullCapacity uses same ID)
        queue.append(1)          // extended info type 1
    
    requestReadNextExtendedHmiInfo()
```

**Iteration:**
```
requestReadNextExtendedHmiInfo():
    if queue.isEmpty():
        log("Finished reading all extended HMI infos")
        onFinished(true)
        return
    
    infoType = queue.dequeue()
    log("Extended hmi Info: <type>")
    
    if infoType == 1:
        readExtendedInfo()       // uses this.extendedReader at this[29]
    else:
        error("Extended HMI info not valid")
        onFinished(false)
```

---

## DaytonHmiComponentLogReader

Reads the component change log from the HMI.

### Protocol

**Entry Point:**
```
startEntryPoint():
    log("Component Log Start Entry Point")
    clearRecordBuffer()
    clearDecodedLog()
    
    if !isFeatureSupported(50):  // ComponentLog / BatteryFullCapacity
        log("Component log not supported")
        onFinished(true)         // not an error
        return
    
    requestComponentLog()
```

**Request:**
```
requestComponentLog():
    log("Request component log")
    payload = QByteArray()
    payload[0] = 19     // sub-ID 0x13 (19) = component log request
    
    // Sent as cmd 0x01 (Read HMI Info) with sub-ID 19
    send(payload)
```

**Response handling:**
The component log uses a multi-packet protocol with ACK:
- `handleMsg()` receives log data packets
- `appendRecords()` appends received bytes to the record buffer
- `sendAck()` acknowledges receipt and requests the next packet
- `handleNak()` handles error responses

---

## DaytonHmiCanScanner

Scans for CAN-connected devices on the HMI's CAN bus.

### Protocol

**Entry Point:**
```
startEntryPoint():
    log("HMI CAN Scanner Entry Point")
    if !isFeatureSupported(52):  // HmiFirmwareCanVersion
        onFinished(false)
        return
    
    // Set CAN firmware version format string
    requestHmiCanInfo(0)   // first request with sub-ID 0
```

**Request:**
```
requestHmiCanInfo(hmiInfo):
    log("HMI Can Info: <hmiInfo>")
    payload = QByteArray()
    payload[0] = 1           // cmd 0x01 (Read HMI Info)
    payload.append(hmiInfo)  // sub-ID byte
    
    send(payload)
```

**Response handling:**
```
handleMsg(msg):
    log("Handle Hmi Can Scanner Msg")
    subId = msg.data[0]  // first byte is the sub-ID
    
    if subId == 0:
        // First response: CAN version info
        if msg.length == 9:
            canMajor = data[7]  // at offset 7
            canMinor = data[8]  // at offset 8
            canPatch = 0
            log("Hmi Can Version: <major.minor>")
            if canMajor == 0:
                error("general_hmi_can_not_detected")
                onFinished(false)
            else:
                requestHmiCanInfo(1)   // request HW version next
        else:
            error("general_protocol_error")
            onFinished(false)
    
    elif subId == 1:
        // Second response: HW version string
        if msg.length == 9:
            hwVersion = QString::fromUtf8(data[1:9])  // 8 bytes as UTF-8
            log("HMI HW: <hwVersion>")
            onFinished(true)
        else:
            error("general_protocol_error")
            onFinished(false)
```

---

## DaytonHmiCanSettingsReader

Reads CAN settings from the HMI.

### Protocol

**Entry Point:**
```
startEntryPoint():
    log("Hmi Can Settings Entry Point")
    if !isFeatureSupported(52):  // HmiFirmwareCanVersion
        onFinished(false)
        return
    
    // Read CAN firmware version from scanner results
    // Store in settings map
    onFinished(true)  // completes immediately with cached data
```

This reader primarily uses data already read by DaytonHmiCanScanner rather than
making its own protocol requests.

---

## HMI Info Sub-IDs Summary (cmd 0x01)

These are the sub-ID bytes sent as the first data byte in cmd 0x01 (Read HMI Info):

| Sub-ID | Hex  | Used By                        | Purpose |
|--------|------|--------------------------------|---------|
|  0     | 0x00 | DaytonHmiCanScanner            | CAN firmware version info |
|  1     | 0x01 | DaytonHmiCanScanner            | CAN HW version string |
|  7     | 0x07 | DaytonDeviceSpecificInfoGetter | Device-specific info (+ device type byte) |
|  9     | 0x09 | DaytonSystemStatusReader       | System status bitmask |
| 10     | 0x0A | DaytonProtocolVersionReader    | BLE + USB protocol version |
| 19     | 0x13 | DaytonHmiComponentLogReader    | Component log data |

Additional sub-IDs are used by DaytonHmiScanner and other readers (serial number,
firmware version, model ID, etc.) -- documented in 04-peripheral-scanners.md.

## Motor Info Sub-IDs (cmd 0x02)

| Sub-ID | Hex  | Used By                  | Purpose |
|--------|------|--------------------------|---------|
| 23     | 0x17 | DaytonFastBikeDetector   | Motor limp mode status |

---

## Implementation Notes for Web App

### Startup Sequence

1. **Read protocol version first** (sub-ID 0x0A via cmd 0x01)
   - Parse BLE (byte 1) and USB (byte 2) protocol versions
   - USB version is used for all feature checks

2. **Initialize feature map**
   - Load the min-protocol-version map (from config/embedded data)
   - For each feature, check `usbProtocolVersion >= minVersion`

3. **Read system status** (sub-ID 0x09 via cmd 0x01)
   - Poll with 100ms retry until requested bits are set
   - Bitmask is little-endian, variable length

4. **Run parallel readers** based on feature support:
   - AdditionalInfoReader: features 25, 39, 42
   - ExtendedSettingsReader: feature 50
   - ComponentLogReader: feature 50
   - CanScanner: feature 52
   - FastBikeDetector: feature 31

### Command Construction Pattern

All read commands follow this pattern:
```javascript
// cmd 0x01: Read HMI Info
function buildReadHmiInfo(subId, extraData = []) {
    const payload = new Uint8Array([0x01, subId, ...extraData]);
    return wrapDaytonFrame(payload);
}

// cmd 0x02: Read Motor Info  
function buildReadMotorInfo(subId) {
    const payload = new Uint8Array([0x02, subId]);
    return wrapDaytonFrame(payload);
}
```

### Response Parsing

Responses echo the sub-ID as the first data byte, followed by the actual payload.
Length checking is important -- the code validates `msg.length` before parsing.

### Error Handling

- NAK responses include an error code byte
- Common error strings: `general_protocol_error`, `general_hmi_write_data_failed`,
  `general_hmi_read_specific_info_failed`, `general_hmi_can_not_detected`
- On error, functions call `onFinished(false)` to propagate failure up the chain
