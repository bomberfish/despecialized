import { snackbar } from 'm3-svelte';
import { DaytonDevice, decodeString, isWebHidSupported, type CommandResult } from './dayton';
import { DEFAULT_CIRCUMFERENCE, getOriginal, recordFirstRead } from './original.svelte';
import { readBattery, type BatteryInfo } from './service';
import { settings } from './settings.svelte';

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
	driveParams: Map<number, Uint8Array>;
	battery: BatteryInfo | null;
}

export type LogLevel = 'info' | 'success' | 'error' | 'warn' | 'cmd';

export interface LogEntry {
	timestamp: Date;
	level: LogLevel;
	message: string;
}

/** Identifies a bike for remembering its original circumference. */
export function bikeKey(b: Pick<BikeState, 'bikeSerial' | 'hmiSerial'>) {
	return b.bikeSerial || b.hmiSerial || 'unknown';
}


function createAppState() {
	const device = new DaytonDevice();
	let connected = $state(false);
	let connecting = $state(false);
	let bike = $state<BikeState | null>(null);
	let logs = $state<LogEntry[]>([]);
	let busy = $state(false);
	let readProgress = $state<number | null>(null);
	/** False until the startup auto-reconnect attempt has finished. */
	let ready = $state(false);
	let deviceInfo = $state<{ productName?: string; serialNumber?: string } | null>(null);

	const original = $derived(bike ? getOriginal(bikeKey(bike)) : undefined);
	const originalCirc = $derived(original?.mm ?? DEFAULT_CIRCUMFERENCE);
	// The motor's limit is in "perceived" km/h; a smaller stored circumference makes it
	// perceive less speed, so the real-world cutoff scales by original / current.
	const effectiveCutoffKmh = $derived(
		bike && bike.wheelCircumference > 0
			? bike.motorSpeedLimitKmh * (originalCirc / bike.wheelCircumference)
			: 0
	);
	const circModified = $derived(!!bike && bike.wheelCircumference !== originalCirc);

	$effect.root(() => {
		$effect(() => {
			device.timeoutMs = settings.responseTimeoutMs;
		});
		$effect(() => {
			const max = settings.maxLogEntries;
			if (logs.length > max) logs.splice(0, logs.length - max);
		});
	});

	function log(level: LogLevel, message: string) {
		logs.push({ timestamp: new Date(), level, message });
		if (logs.length > settings.maxLogEntries) logs.splice(0, logs.length - settings.maxLogEntries);
	}

	function onAttached(how: string) {
		connected = true;
		deviceInfo = device.deviceInfo;
		log('success', `${how} ${deviceInfo?.productName || 'TCDW2'}`);
		snackbar('Device connected');
		if (settings.autoRead) readAll();
	}

	async function connect(): Promise<boolean> {
		if (!isWebHidSupported()) {
			snackbar('WebHID isn’t available in this browser');
			return false;
		}
		connecting = true;
		try {
			await device.connect();
			onAttached('Connected to');
			return true;
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			// Closing the device picker isn't an error worth shouting about.
			if (e instanceof DOMException && e.name === 'NotFoundError') {
				log('info', 'Device selection cancelled');
			} else {
				log('error', `Connection failed: ${msg}`);
				snackbar(`Connection failed: ${msg}`);
			}
			return false;
		} finally {
			connecting = false;
		}
	}

	function handleLost() {
		connected = false;
		bike = null;
		deviceInfo = null;
	}

	function disconnect() {
		device.disconnect();
		handleLost();
		log('info', 'Disconnected');
	}

	async function forget() {
		await device.forget();
		handleLost();
		log('info', 'Device permission revoked');
		snackbar('Device forgotten');
	}

	/** Restore a previously authorized device and watch for unplug/replug. */
	async function init() {
		try {
			await initDevice();
		} finally {
			ready = true;
		}
	}

	async function initDevice() {
		if (!isWebHidSupported()) return;
		navigator.hid.addEventListener('disconnect', (e) => {
			if (!device.isDevice(e.device)) return;
			device.disconnect();
			handleLost();
			log('warn', 'Device unplugged');
			snackbar('Device unplugged');
		});
		navigator.hid.addEventListener('connect', async () => {
			if (connected || !settings.autoReconnect) return;
			try {
				if (await device.reconnect()) onAttached('Reconnected to');
			} catch (e) {
				log('error', `Reconnect failed: ${e}`);
			}
		});
		if (settings.autoReconnect) {
			connecting = true;
			try {
				if (await device.reconnect()) onAttached('Reconnected to');
			} catch (e) {
				log('error', `Reconnect failed: ${e}`);
			} finally {
				connecting = false;
			}
		}
	}

	/** Write the circumference, then read it back to make sure it stuck. */
	async function writeCircumferenceVerified(mm: number): Promise<CommandResult> {
		const result = await device.writeCircumference(mm);
		if (!result.ok) return result;
		await new Promise((r) => setTimeout(r, 200));
		const readBack = await device.readCircumference();
		if (readBack !== mm) {
			return { ok: false, error: `read-back mismatch (bike reports ${readBack ?? 'nothing'})` };
		}
		log('info', `Verified circumference: ${readBack} mm`);
		return result;
	}

	/**
	 * Run a one-off device operation with the busy indicator, logging and a friendly error.
	 * Returns undefined if this one throws, or if another operation is running and `wait` isn't set.
	 */
	async function task<T>(
		label: string,
		fn: () => Promise<T>,
		opts: { wait?: boolean } = {}
	): Promise<T | undefined> {
		if (busy && opts.wait) {
			// Page loads queue up behind whatever is running (e.g. the read after connecting).
			while (busy) await new Promise((r) => setTimeout(r, 50));
		} else if (busy) {
			snackbar('Wait for the current operation to finish');
			return undefined;
		}
		busy = true;
		try {
			return await fn();
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			log('error', `${label} failed: ${msg}`);
			snackbar(`${label} failed: ${msg}`);
			return undefined;
		} finally {
			busy = false;
		}
	}

	async function readAll() {
		if (!device.connected || busy) return;
		busy = true;
		readProgress = 0;
		log('cmd', 'Reading all device state...');

		const totalSteps = 13 + 0x1e;
		let step = 0;
		const tick = () => (readProgress = ++step / totalSteps);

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
				driveParams: new Map(),
				battery: null
			};

			const str = async (type: number) => {
				const data = await device.readHmiInfo(type);
				tick();
				return data ? decodeString(data) : '';
			};

			state.hmiSerial = await str(0x03);
			state.hwVersion = await str(0x01);
			state.bikeSerial = await str(0x02);
			state.modelYear = await str(0x04);
			state.speedClass = await str(0x05);
			state.category = await str(0x0b);

			const protoVer = await device.readHmiInfo(0x0a);
			tick();
			if (protoVer && protoVer.length >= 2) {
				state.bleProtocolVer = protoVer[0];
				state.usbProtocolVer = protoVer[1];
			}

			const activation = await device.readHmiInfo(0x0d);
			tick();
			if (activation) state.activated = activation[0] !== 0;

			const motorSer = await device.readMotorInfo(0x02);
			tick();
			if (motorSer) state.motorSerial = decodeString(motorSer);

			const motorFw = await device.readMotorInfo(0x03);
			tick();
			if (motorFw) state.motorFirmware = decodeString(motorFw);

			const circ = await device.readCircumference();
			tick();
			if (circ !== null) state.wheelCircumference = circ;

			const limit = await device.readMotorSpeedLimit();
			tick();
			if (limit !== null) state.motorSpeedLimitKmh = limit;

			for (let sub = 0; sub <= 0x1d; sub++) {
				const val = await device.readDriveParam(sub);
				tick();
				if (val) state.driveParams.set(sub, val);
			}

			state.battery = await readBattery(device, 0).catch(() => null);
			tick();

			recordFirstRead(bikeKey(state), state.wheelCircumference);
			bike = state;
			log('success', `Read complete — ${state.bikeSerial} (${state.speedClass})`);
		} catch (e) {
			log('error', `Read failed: ${e}`);
			snackbar('Couldn’t read the device');
		} finally {
			busy = false;
			readProgress = null;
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
		get deviceInfo() {
			return deviceInfo;
		},
		get bike() {
			return bike;
		},
		/** What we know about this bike's factory circumference, if anything. */
		get original() {
			return original;
		},
		get originalCirc() {
			return originalCirc;
		},
		get effectiveCutoffKmh() {
			return effectiveCutoffKmh;
		},
		get circModified() {
			return circModified;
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
		get readProgress() {
			return readProgress;
		},
		get ready() {
			return ready;
		},
		clearLogs() {
			logs.splice(0);
		},
		init,
		connect,
		disconnect,
		forget,
		readAll,
		task,
		writeCircumferenceVerified,
		log
	};
}

export const app = createAppState();
