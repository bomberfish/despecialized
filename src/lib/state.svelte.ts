import { DaytonDevice, decodeString, le16, ORIGINAL_CIRCUMFERENCE } from './dayton';

export interface BikeState {
	hmiSerial: string;
	hwVersion: string;
	bikeSerial: string;
	modelYear: string;
	category: string;
	speedClass: string;
	bleProtocolVer: number;
	usbProtocolVer: number;
	activated: boolean;
	motorSerial: string;
	motorFirmware: string;
	motorSpeedLimitKmh: number;
	wheelCircumference: number;
	effectiveCutoffKmh: number;
	driveParams: Map<number, Uint8Array>;
}

export type LogLevel = 'info' | 'success' | 'error' | 'warn' | 'cmd';

export interface LogEntry {
	timestamp: Date;
	level: LogLevel;
	message: string;
}

function createAppState() {
	let device = $state(new DaytonDevice());
	let connected = $state(false);
	let connecting = $state(false);
	let bike = $state<BikeState | null>(null);
	let logs = $state<LogEntry[]>([]);
	let busy = $state(false);
	let currentTab = $state('dashboard');

	function log(level: LogLevel, message: string) {
		logs.push({ timestamp: new Date(), level, message });
		if (logs.length > 500) logs.splice(0, logs.length - 500);
	}

	async function connect() {
		connecting = true;
		try {
			await device.connect();
			connected = true;
			log('success', 'Connected to TCDW2');
		} catch (e) {
			log('error', `Connection failed: ${e}`);
			throw e;
		} finally {
			connecting = false;
		}
	}

	async function disconnect() {
		device.disconnect();
		connected = false;
		bike = null;
		log('info', 'Disconnected');
	}

	async function readAll() {
		if (!device.connected) return;
		busy = true;
		log('cmd', 'Reading all device state...');

		try {
			const state: BikeState = {
				hmiSerial: '',
				hwVersion: '',
				bikeSerial: '',
				modelYear: '',
				category: '',
				speedClass: '',
				bleProtocolVer: 0,
				usbProtocolVer: 0,
				activated: false,
				motorSerial: '',
				motorFirmware: '',
				motorSpeedLimitKmh: 0,
				wheelCircumference: 0,
				effectiveCutoffKmh: 0,
				driveParams: new Map()
			};

			const hmiSerial = await device.readHmiInfo(0x03);
			if (hmiSerial) state.hmiSerial = decodeString(hmiSerial);

			const hwVer = await device.readHmiInfo(0x01);
			if (hwVer) state.hwVersion = decodeString(hwVer);

			const bikeSer = await device.readHmiInfo(0x02);
			if (bikeSer) state.bikeSerial = decodeString(bikeSer);

			const modelYear = await device.readHmiInfo(0x04);
			if (modelYear) state.modelYear = decodeString(modelYear);

			const speedClass = await device.readHmiInfo(0x05);
			if (speedClass) state.speedClass = decodeString(speedClass);

			const category = await device.readHmiInfo(0x0b);
			if (category) state.category = decodeString(category);

			const protoVer = await device.readHmiInfo(0x0a);
			if (protoVer && protoVer.length >= 2) {
				state.bleProtocolVer = protoVer[0];
				state.usbProtocolVer = protoVer[1];
			}

			const activation = await device.readHmiInfo(0x0d);
			if (activation) state.activated = activation[0] !== 0;

			const motorSer = await device.readMotorInfo(0x02);
			if (motorSer) state.motorSerial = decodeString(motorSer);

			const motorFw = await device.readMotorInfo(0x03);
			if (motorFw) state.motorFirmware = decodeString(motorFw);

			const circ = await device.readCircumference();
			if (circ !== null) state.wheelCircumference = circ;

			const limit = await device.readMotorSpeedLimit();
			if (limit !== null) {
				state.motorSpeedLimitKmh = limit;
				if (state.wheelCircumference > 0) {
					state.effectiveCutoffKmh =
						limit * (ORIGINAL_CIRCUMFERENCE / state.wheelCircumference);
				}
			}

			for (let sub = 0; sub <= 0x1d; sub++) {
				const val = await device.readDriveParam(sub);
				if (val) state.driveParams.set(sub, val);
			}

			bike = state;
			log('success', `Read complete — ${state.bikeSerial} (${state.speedClass})`);
		} catch (e) {
			log('error', `Read failed: ${e}`);
		} finally {
			busy = false;
		}
	}

	return {
		get device() {
			return device;
		},
		get connected() {
			return connected;
		},
		get connecting() {
			return connecting;
		},
		get bike() {
			return bike;
		},
		get logs() {
			return logs;
		},
		get busy() {
			return busy;
		},
		set busy(v: boolean) {
			busy = v;
		},
		get currentTab() {
			return currentTab;
		},
		set currentTab(v: string) {
			currentTab = v;
		},
		connect,
		disconnect,
		readAll,
		log
	};
}

export const app = createAppState();
