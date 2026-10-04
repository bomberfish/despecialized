/**
 * Service & diagnostics protocol layer, on top of the Dayton transport in dayton.ts.
 *
 * Command meanings come from Turbo Studio reverse engineering (see docs/*.md), cross-checked
 * against live probes of a 2026 Turbo Vado (docs/dayton-usb-commands.md). Where those disagree,
 * the hardware-verified behaviour wins — e.g. wheel circumference lives on motor 0x18/0x1D sub
 * 0x05, not drive param 0x05. Commands are multiplexed by sub-command, so the same command byte
 * can mean different things (cmd 0x1D sub 0x05 = circumference, sub 0x07/0x08 = error masks).
 *
 * Unsupported features are detected by the display NAKing them, never assumed.
 */
import {
	type CommandResult,
	type DaytonDevice,
	decodeString,
	errorMessage,
	hexString,
	le16,
	nakCode
} from './dayton';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const u32 = (d: Uint8Array, o = 0) =>
	(d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
export const i16 = (d: Uint8Array, o = 0) => {
	const v = le16(d, o);
	return v & 0x8000 ? v - 0x10000 : v;
};
const le32Bytes = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

/** Outcome of reading something that a bike may not support. */
export type Probe<T> =
	| { status: 'ok'; value: T; raw: Uint8Array }
	| { status: 'unsupported'; reason: string }
	| { status: 'error'; reason: string };

/** Send `[sub]` on `cmd`, strip the sub-command echo, and decode. */
async function probe<T>(
	dev: DaytonDevice,
	cmd: number,
	payload: number[],
	decode: (d: Uint8Array) => T
): Promise<Probe<T>> {
	const res = await dev.sendCommand(cmd, new Uint8Array(payload));
	return interpret(res, decode, payload.length > 0);
}

function interpret<T>(res: CommandResult, decode: (d: Uint8Array) => T, hasEcho: boolean): Probe<T> {
	if (!res.ok) {
		const code = nakCode(res);
		// "Unknown command", "Command error" and "Unknown motor error" all mean "not here".
		if (code === 0x02 || code === 0x03 || code === 0x0a || code === 0x07) {
			return { status: 'unsupported', reason: errorMessage(res.error) };
		}
		return { status: 'error', reason: errorMessage(res.error) };
	}
	const data = hasEcho ? res.data.slice(1) : res.data;
	if (data.length === 0) return { status: 'unsupported', reason: 'Empty response' };
	try {
		return { status: 'ok', value: decode(data), raw: data };
	} catch (e) {
		return { status: 'error', reason: e instanceof Error ? e.message : String(e) };
	}
}

/** Write a value and report a plain-language result. */
async function write(dev: DaytonDevice, cmd: number, payload: number[]): Promise<CommandResult> {
	return dev.sendCommand(cmd, new Uint8Array(payload));
}

const HMI_ERASE_MAGIC = [0x6b, 0xae, 0x1f, 0xe4];

/**
 * Write an HMI info field. Some fields must be erased first (the display answers "Invalid
 * state" otherwise — verified for the speed class), so retry with erase-before-write.
 */
export async function writeHmiField(dev: DaytonDevice, type: number, value: number[]) {
	const first = await write(dev, 0x08, [type, ...value]);
	if (first.ok || nakCode(first) !== 0x08) return first;
	const erase = await write(dev, 0x08, [type, ...HMI_ERASE_MAGIC]);
	if (!erase.ok) return erase;
	await sleep(200);
	return write(dev, 0x08, [type, ...value]);
}

// ───────────────────────────── System & protocol ─────────────────────────────

export interface ProtocolVersion {
	ble: number;
	usb: number;
}

export const readProtocolVersion = (dev: DaytonDevice) =>
	probe(dev, 0x01, [0x0a], (d) => ({ ble: d[0], usb: d[1] }) as ProtocolVersion);

export const SYSTEM_STATUS_BITS = [
	{ bit: 0x02, label: 'Bike serial mismatch', tone: 'warn' },
	{ bit: 0x04, label: 'Motor present', tone: 'ok' },
	{ bit: 0x08, label: 'Motor info available', tone: 'ok' },
	{ bit: 0x10, label: 'Battery info available', tone: 'ok' },
	{ bit: 0x20, label: 'Fast bike detected', tone: 'warn' },
	{ bit: 0x40, label: 'Motor in bootloader', tone: 'warn' },
	{ bit: 0x80, label: 'Radar info available', tone: 'ok' },
	{ bit: 0x100, label: 'Charging now', tone: 'ok' }
] as const;

/** HMI info 0x09: little-endian status bitmask. */
export const readSystemStatus = (dev: DaytonDevice) =>
	probe(dev, 0x01, [0x09], (d) => d.reduce((acc, b, i) => acc | (b << (i * 8)), 0) >>> 0);

// ───────────────────────────── Battery ─────────────────────────────

export interface BatteryInfo {
	present: boolean;
	type?: number;
	firmware?: string;
	hardware?: string;
	serial?: string;
	cycles?: number;
	soh?: number;
	soc?: number;
	model?: string;
	maxSoc?: number;
	fullCapacity?: number;
	raw: Record<number, string>;
}

export const BATTERY_CMD = [0x19, 0x1a] as const;

/** Read every documented battery field. Fields the battery NAKs are simply left out. */
export async function readBattery(dev: DaytonDevice, index: 0 | 1): Promise<BatteryInfo> {
	const cmd = BATTERY_CMD[index];
	const info: BatteryInfo = { present: false, raw: {} };
	const get = async (sub: number) => {
		const r = await probe(dev, cmd, [sub], (d) => d);
		if (r.status !== 'ok') return null;
		info.raw[sub] = hexString(r.raw);
		return r.value;
	};

	const type = await get(0x00);
	info.type = type?.[0];
	// Probed: main battery reports type 1, a missing extender reports 0.
	if (!type || type[0] === 0) return info;
	info.present = true;

	const fw = await get(0x01);
	if (fw && fw.length >= 3) info.firmware = `${fw[1]}.${fw[0]}.${fw[2]}`;
	else if (fw) info.firmware = Array.from(fw).join('.');
	const hw = await get(0x02);
	if (hw && hw.length >= 2) info.hardware = `${hw[1].toString(16)}.${hw[0].toString(16)}`.toUpperCase();
	const sn = await get(0x03);
	if (sn) info.serial = decodeString(sn).trim();
	const cyc = await get(0x04);
	if (cyc && cyc.length >= 2) info.cycles = le16(cyc);
	const soh = await get(0x05);
	if (soh) info.soh = soh[0];
	const soc = await get(0x06);
	if (soc) info.soc = soc[0];
	const model = await get(0x07);
	if (model) info.model = decodeString(model).trim();
	const max = await get(0x0c);
	if (max) info.maxSoc = max[0];
	const cap = await get(0x0d);
	if (cap && cap.length >= 2) info.fullCapacity = le16(cap);
	return info;
}

/** Charge limit (max SOC), 1–100 %. 100 means "no limit". */
export function writeChargeLimit(dev: DaytonDevice, index: 0 | 1, percent: number) {
	const v = Math.max(1, Math.min(100, Math.round(percent)));
	return write(dev, BATTERY_CMD[index], [0x0c, v]);
}

// ───────────────────────────── Tune & ride settings ─────────────────────────────

export interface TuneParamDef {
	sub: number;
	key: string;
	label: string;
	description: string;
	kind: 'levels' | 'pair' | 'toggle';
}

/** Tune parameters on drive param subs 0x00–0x07 (cmd 0x20 read / 0x21 write). */
export const TUNE_PARAMS: TuneParamDef[] = [
	{ sub: 0x00, key: 'support', label: 'Assist support', description: 'How much the motor multiplies your pedalling in each assist mode.', kind: 'levels' },
	{ sub: 0x01, key: 'peakPower', label: 'Peak power', description: 'Maximum motor power available in each assist mode.', kind: 'levels' },
	{ sub: 0x02, key: 'shuttleMode', label: 'Shuttle mode', description: 'Full power regardless of pedalling — for shuttling uphill.', kind: 'toggle' },
	{ sub: 0x03, key: 'overBoost', label: 'Over-boost', description: 'Short bursts above peak power.', kind: 'toggle' },
	{ sub: 0x04, key: 'accResponse', label: 'Acceleration response', description: 'How quickly the motor ramps up when you push the pedals.', kind: 'pair' },
	{ sub: 0x05, key: 'rangeExtenderFirst', label: 'Use range extender first', description: 'Drain the extender battery before the main one.', kind: 'toggle' },
	{ sub: 0x06, key: 'beeperMode', label: 'Beeper', description: 'Audible beeps from the display.', kind: 'toggle' },
	{ sub: 0x07, key: 'stealthMode', label: 'Stealth mode', description: 'Dims the display and silences feedback.', kind: 'toggle' }
];

/** Read each tune parameter's raw bytes; undefined when the bike doesn't support it. */
export async function readTune(dev: DaytonDevice) {
	const out: Record<number, Probe<number[]>> = {};
	for (const p of TUNE_PARAMS) out[p.sub] = await probe(dev, 0x20, [p.sub], (d) => Array.from(d));
	return out;
}

/** Write changed tune params one at a time with the 100 ms gap Turbo Studio uses. */
export async function writeTune(dev: DaytonDevice, changes: { sub: number; bytes: number[] }[]) {
	for (const c of changes) {
		const r = await write(dev, 0x21, [c.sub, ...c.bytes]);
		if (!r.ok) return { ok: false as const, sub: c.sub, error: errorMessage(r.error) };
		await sleep(100);
	}
	return { ok: true as const };
}

export const DRIVE_MODES = [
	{ value: 1, label: 'Eco' },
	{ value: 2, label: 'Sport' },
	{ value: 3, label: 'Turbo' },
	{ value: 4, label: 'Custom' }
];

export const readDriveMode = (dev: DaytonDevice) => probe(dev, 0x20, [0x0f], (d) => d[0]);
export const writeDriveMode = (dev: DaytonDevice, mode: number) => write(dev, 0x21, [0x0f, mode]);

export const LIMP_MODES: Record<number, string> = {
	0: 'Off',
	1: 'Not active',
	2: 'Algorithm only',
	3: 'Detection active',
	4: 'Detected once',
	5: 'Permanent'
};
export const readLimpMode = (dev: DaytonDevice) => probe(dev, 0x20, [0x17], (d) => d[0]);
export const writeLimpMode = (dev: DaytonDevice, mode: number) => write(dev, 0x21, [0x17, mode]);

export const readSecondarySpeed = (dev: DaytonDevice, which: 'limit' | 'default') =>
	probe(dev, 0x20, [which === 'limit' ? 0x23 : 0x28], (d) => d[0]);
export const writeSecondarySpeed = (dev: DaytonDevice, which: 'limit' | 'default', v: number) =>
	write(dev, 0x21, [which === 'limit' ? 0x23 : 0x28, v]);

/** China-market overspeed beeper flag (HMI info 0x11). */
export const readChinaBeeper = (dev: DaytonDevice) => probe(dev, 0x01, [0x11], (d) => d[0] !== 0);
export const writeChinaBeeper = (dev: DaytonDevice, on: boolean) => writeHmiField(dev, 0x11, [on ? 1 : 0]);

// ───────────────────────────── Logs ─────────────────────────────

export interface StoredLog {
	format: 'event' | 'error' | 'empty';
	packets: number;
	bytes: Uint8Array;
	/** 16-byte records for event logs; error logs are kept as one blob (layout varies by model). */
	records: Uint8Array[];
}

/**
 * Read the display's stored log (cmd 0x10, then 0x11 ACKs). Turbo Studio has two framings for
 * this exchange — event logs (16-byte records ending in an 0xFF record) and error logs (each
 * packet starts with a uint16 packet index and total) — so detect which one we got.
 */
export async function readStoredLog(
	dev: DaytonDevice,
	onProgress?: (done: number, total: number | null) => void,
	maxPackets = 2000
): Promise<StoredLog> {
	const ACCEPT = { accept: [0x10, 0x11] };
	let res = await dev.sendCommand(0x10, new Uint8Array(), ACCEPT);
	if (!res.ok) {
		if (nakCode(res) === 0x07) return { format: 'empty', packets: 0, bytes: new Uint8Array(), records: [] };
		throw new Error(errorMessage(res.error));
	}

	const chunks: number[] = [];
	const first = res.data;
	const looksIndexed =
		first.length >= 4 && le16(first, 0) === 0 && le16(first, 2) >= 1 && le16(first, 2) <= maxPackets;

	if (looksIndexed) {
		let data = first;
		for (let packets = 1; packets <= maxPackets; packets++) {
			const index = le16(data, 0);
			const total = le16(data, 2);
			chunks.push(...data.slice(4));
			onProgress?.(index + 1, total);
			if (index >= total - 1) {
				const bytes = new Uint8Array(chunks);
				return { format: 'error', packets, bytes, records: [] };
			}
			res = await dev.sendCommand(0x11, new Uint8Array([data[0], data[1]]), ACCEPT);
			if (!res.ok) throw new Error(errorMessage(res.error));
			data = res.data;
		}
		throw new Error('Log is larger than expected — stopped reading');
	}

	const records: Uint8Array[] = [];
	let data = first;
	for (let packets = 1; packets <= maxPackets; packets++) {
		for (let o = 0; o + 16 <= data.length; o += 16) {
			const rec = data.slice(o, o + 16);
			if (rec[0] === 0xff) {
				const bytes = new Uint8Array(chunks);
				return { format: records.length ? 'event' : 'empty', packets, bytes, records };
			}
			chunks.push(...rec);
			records.push(rec);
		}
		onProgress?.(packets, null);
		res = await dev.sendCommand(0x11, new Uint8Array(), ACCEPT);
		if (!res.ok) {
			// The display NAKs "data not found" once there's nothing left.
			if (nakCode(res) === 0x07) break;
			throw new Error(errorMessage(res.error));
		}
		if (res.data.length === 0) break;
		data = res.data;
	}
	return { format: records.length ? 'event' : 'empty', packets: records.length, bytes: new Uint8Array(chunks), records };
}

/** Erase the stored error log (cmd 0x12 with magic 0x9312804B, little-endian). */
export const eraseErrorLog = (dev: DaytonDevice) => write(dev, 0x12, [0x4b, 0x80, 0x12, 0x93]);

/** Plausible Unix timestamp → Date, else null. */
export function plausibleTime(seconds: number): Date | null {
	return seconds >= 1514764800 && seconds <= 2208988800 ? new Date(seconds * 1000) : null;
}

// ───────────────────────────── Motor ─────────────────────────────

export const readCalibrationSupport = (dev: DaytonDevice) => probe(dev, 0x18, [0x0c], (d) => d[0] === 1);

export const CALIBRATION_STATUS: Record<number, string> = { 0: 'Idle', 1: 'In progress', 2: 'Completed' };

export async function calibrationCommand(dev: DaytonDevice, sub: 1 | 2 | 3) {
	const res = await dev.sendCommand(0x22, new Uint8Array([sub]));
	if (!res.ok) return { ok: false as const, error: errorMessage(res.error), nak: nakCode(res) };
	// Status replies are [0x02, status, error].
	return { ok: true as const, status: res.data[1] ?? null, error: res.data[2] ?? null };
}

/** Live wheel speed (cmd 0x1B) — raw uint16; the unit isn't documented. */
export const readSpeed = (dev: DaytonDevice) =>
	probe(dev, 0x1b, [], (d) => (d.length >= 2 ? le16(d) : d[0]));

/** Live torque sensor (cmd 0x1E): angle in degrees and torque in Nm, both ×100 on the wire. */
export const readTorqueLive = (dev: DaytonDevice) =>
	probe(dev, 0x1e, [], (d) => {
		if (d.length < 4) throw new Error('Short torque reply');
		return { angle: le16(d, 0) / 100, torque: i16(d, 2) / 100 };
	});

/** Motor counters (motor info 0x0D): little-endian uint32s. Meaning isn't documented. */
export const readMotorCounters = (dev: DaytonDevice) =>
	probe(dev, 0x18, [0x0d], (d) => {
		const out: number[] = [];
		for (let o = 0; o + 4 <= d.length; o += 4) out.push(u32(d, o));
		return out;
	});

/** Gear ratio (motor info 0x0A): two uint16s, each 10 × chainring ÷ cog. */
export const readGearRatio = (dev: DaytonDevice) =>
	probe(dev, 0x18, [0x0a], (d) => ({ low: le16(d, 0), high: le16(d, 2) }));
export const readGearRatioEnabled = (dev: DaytonDevice) => probe(dev, 0x18, [0x0b], (d) => d[0] !== 0);

export function gearRatioFor(chainring: number, cog: number) {
	return Math.floor((10 * chainring) / cog);
}
export const writeGearRatio = (dev: DaytonDevice, low: number, high: number) =>
	write(dev, 0x1d, [0x0a, low & 0xff, low >> 8, high & 0xff, high >> 8]);
export const writeGearRatioEnabled = (dev: DaytonDevice, on: boolean) => write(dev, 0x1d, [0x0b, on ? 1 : 0]);

export const readMotorCrc = (dev: DaytonDevice) => probe(dev, 0x18, [0x09], (d) => Array.from(d));
export const writeMotorCrc = (dev: DaytonDevice, crc: number[]) => write(dev, 0x1d, [0x09, ...crc]);
export const readMotorParamsVersion = (dev: DaytonDevice) => probe(dev, 0x18, [0x01], (d) => Array.from(d));
export const writeMotorParamsVersion = (dev: DaytonDevice, v: number) => write(dev, 0x1d, [0x01, v]);

// ───────────────────────────── Components ─────────────────────────────

export interface ComponentScan {
	key: string;
	name: string;
	/** Minimum USB protocol version Turbo Studio requires before asking. */
	minProtocol?: number;
	status: 'detected' | 'absent' | 'unsupported' | 'skipped';
	details: { label: string; value: string }[];
	note?: string;
}

const version = (...parts: number[]) => parts.join('.');

async function scanRadar(dev: DaytonDevice): Promise<ComponentScan['details'] | null> {
	const fw = await probe(dev, 0x23, [0x01], (d) => version((d[1] << 8) | d[0], (d[3] << 8) | d[2], 0));
	if (fw.status !== 'ok') return null;
	const details = [{ label: 'Firmware', value: fw.value }];
	const hw = await probe(dev, 0x23, [0x02], (d) => d[0]);
	if (hw.status === 'ok') details.push({ label: 'Hardware', value: String(hw.value) });
	const sn = await probe(dev, 0x23, [0x03], (d) => decodeString(d.slice(0, 9)));
	if (sn.status === 'ok') details.push({ label: 'Serial', value: sn.value });
	return details;
}

async function scanRemote(dev: DaytonDevice): Promise<ComponentScan['details'] | null> {
	const fw = await probe(dev, 0x29, [0x01], (d) => ({ major: d[0], minor: d[1] }));
	if (fw.status !== 'ok' || fw.value.major === 0) return null;
	const details = [{ label: 'Firmware', value: version(fw.value.major, fw.value.minor, 0) }];
	const type = await probe(dev, 0x29, [0x00], (d) => d[0]);
	if (type.status === 'ok') details.push({ label: 'Type', value: String(type.value) });
	const hw = await probe(dev, 0x29, [0x02], (d) => decodeString(d));
	if (hw.status === 'ok') details.push({ label: 'Hardware', value: hw.value });
	const sn = await probe(dev, 0x29, [0x03], (d) => String(u32(d)));
	if (sn.status === 'ok') details.push({ label: 'Serial', value: sn.value });
	const date = await probe(dev, 0x29, [0x04], (d) => decodeString(d));
	if (date.status === 'ok') details.push({ label: 'Date code', value: date.value });
	if (type.status === 'ok' && type.value === 2) {
		const v = await probe(dev, 0x29, [0x05], (d) => i16(d));
		if (v.status === 'ok') details.push({ label: 'Battery (raw)', value: String(v.value) });
	}
	return details;
}

async function scanJunctionBox(dev: DaytonDevice): Promise<ComponentScan['details'] | null> {
	const fw = await probe(dev, 0x2b, [0x01], (d) => d[0]);
	if (fw.status !== 'ok' || fw.value === 0) return null;
	const details = [{ label: 'Firmware', value: version(0, fw.value, 0) }];
	const type = await probe(dev, 0x2b, [0x02], (d) => decodeString(d));
	if (type.status === 'ok') details.push({ label: 'Component', value: type.value });
	return details;
}

async function scanEnviolo(dev: DaytonDevice, usbProtocol: number): Promise<ComponentScan['details'] | null> {
	// Scanner replies carry the version at different offsets depending on protocol version.
	const fw = await probe(dev, 0x25, [0x01], (d) =>
		usbProtocol >= 64 ? version(d[0], 0, 0) : version(d[4], d[5], d[6])
	);
	if (fw.status !== 'ok' || /^0\.0\.0$/.test(fw.value)) return null;
	return [{ label: 'Firmware', value: fw.value }];
}

async function scanTorqueSensor(dev: DaytonDevice): Promise<ComponentScan['details'] | null> {
	const info = await probe(dev, 0x18, [0x0f], (d) => d);
	if (info.status !== 'ok' || info.value.length < 5) return null;
	const d = info.value;
	const details = [
		{ label: 'Firmware', value: version(d[0], d[1], d[2]) },
		{ label: 'Component', value: hexString(d.slice(3, 5)).replace(' ', '').toUpperCase() }
	];
	const sn = await probe(dev, 0x18, [0x10], (x) => String(u32(x)));
	if (sn.status === 'ok') details.push({ label: 'Serial', value: sn.value });
	return details;
}

/** Scan for peripherals the display can see, honouring Turbo Studio's protocol gates. */
export async function scanComponents(dev: DaytonDevice, usbProtocol: number): Promise<ComponentScan[]> {
	const plan: {
		key: string;
		name: string;
		minProtocol?: number;
		run: () => Promise<ComponentScan['details'] | null>;
	}[] = [
		{ key: 'radar', name: 'Radar (Garmin Varia)', minProtocol: 27, run: () => scanRadar(dev) },
		{ key: 'remote', name: 'Handlebar remote', minProtocol: 56, run: () => scanRemote(dev) },
		{ key: 'sjb', name: 'Smart Junction Box', minProtocol: 59, run: () => scanJunctionBox(dev) },
		{ key: 'enviolo', name: 'Enviolo hub', minProtocol: 58, run: () => scanEnviolo(dev, usbProtocol) },
		{ key: 'torque', name: 'Torque sensor', run: () => scanTorqueSensor(dev) }
	];
	const out: ComponentScan[] = [];
	for (const p of plan) {
		if (p.minProtocol && usbProtocol < p.minProtocol) {
			out.push({
				key: p.key,
				name: p.name,
				minProtocol: p.minProtocol,
				status: 'skipped',
				details: [],
				note: `Needs display protocol ${p.minProtocol}+ (this one is ${usbProtocol})`
			});
			continue;
		}
		const details = await p.run();
		out.push({
			key: p.key,
			name: p.name,
			minProtocol: p.minProtocol,
			status: details ? 'detected' : 'absent',
			details: details ?? []
		});
	}
	return out;
}

// ───────────────────────────── Maintenance ─────────────────────────────

export interface ServiceActivity {
	dueDate: number;
	active: boolean;
	id: number;
}

/** Service reminder (HMI info 0x1D): due date (uint32), active flag, service id (uint32). */
export const readServiceActivity = (dev: DaytonDevice) =>
	probe(dev, 0x01, [0x1d], (d) => {
		if (d.length < 9) throw new Error(`Unexpected length ${d.length}`);
		return { dueDate: u32(d, 0), active: d[4] !== 0, id: u32(d, 5) } as ServiceActivity;
	});

export const writeServiceActivity = (dev: DaytonDevice, s: ServiceActivity) =>
	writeHmiField(dev, 0x1d, [...le32Bytes(s.dueDate), s.active ? 1 : 0, ...le32Bytes(s.id)]);

/** Set the display clock to now (cmd 0x09, Unix seconds little-endian). */
export const writeTimestamp = (dev: DaytonDevice, date = new Date()) =>
	write(dev, 0x09, le32Bytes(Math.floor(date.getTime() / 1000)));

/** Timezone offset in 15-minute steps; protocol 14+ also carries a DST flag. */
export function timezonePayload(usbProtocol: number, date = new Date()) {
	const quarters = Math.round(-date.getTimezoneOffset() / 15);
	const jan = new Date(date.getFullYear(), 0, 1).getTimezoneOffset();
	const jul = new Date(date.getFullYear(), 6, 1).getTimezoneOffset();
	const dst = date.getTimezoneOffset() < Math.max(jan, jul);
	const offset = quarters & 0xff;
	return usbProtocol >= 14 ? [offset, 0, dst ? 1 : 0] : [offset];
}
export const writeTimezone = (dev: DaytonDevice, usbProtocol: number) =>
	write(dev, 0x0b, timezonePayload(usbProtocol));

export const readActivation = (dev: DaytonDevice) => probe(dev, 0x01, [0x0d], (d) => d[0] !== 0);
export const writeActivation = (dev: DaytonDevice, on: boolean) => writeHmiField(dev, 0x0d, [on ? 1 : 0]);

// ───────────────────────────── Locks ─────────────────────────────

export const LOCK_NAMES = ['Battery lock', 'Frame lock'] as const;
export const LOCK_READ_CMD = [0x31, 0x39] as const;
export const LOCK_WRITE_CMD = [0x32, 0x3a] as const;

export const LOCK_STATES: Record<number, string> = {
	0: 'Unknown',
	1: 'Locked',
	2: 'Unlocked',
	18: 'Needs inspection'
};

export const readLockStatus = (dev: DaytonDevice, index: 0 | 1) =>
	probe(dev, LOCK_READ_CMD[index], [0x01], (d) => d[0]);

export const writeLockStatus = (dev: DaytonDevice, index: 0 | 1, state: number) =>
	write(dev, LOCK_WRITE_CMD[index], [0x01, state]);

// ───────────────────────────── HMI identity ─────────────────────────────

export interface HmiIdentity {
	model: string;
	serial: string;
	year: string;
}

export async function readHmiIdentity(dev: DaytonDevice): Promise<HmiIdentity> {
	const str = async (type: number) => {
		const r = await probe(dev, 0x01, [type], (d) => decodeString(d));
		return r.status === 'ok' ? r.value : '';
	};
	return { model: await str(0x03), serial: await str(0x02), year: await str(0x04) };
}

export const HMI_IDENTITY_FIELDS = [
	{ key: 'model', type: 0x03, label: 'HMI model', maxLen: 50 },
	{ key: 'serial', type: 0x02, label: 'Bike serial', maxLen: 16 },
	{ key: 'year', type: 0x04, label: 'Model year', maxLen: 4 }
] as const;

// ───────────────────────────── Export helpers ─────────────────────────────

/** Trigger a browser download of `data`. */
export function download(filename: string, data: BlobPart, type = 'application/octet-stream') {
	const url = URL.createObjectURL(new Blob([data], { type }));
	const a = Object.assign(document.createElement('a'), { href: url, download: filename });
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
