const VID = 0x1915;
const PID = 0x520c;
const DLE = 0x10;
const STX = 0x02;
const REPORT_SIZE = 64;

export const SPEED_CLASSES = ['20mph', '25kph', '28mph', '25kphTW', '25kphJP', '15kph', '10mph'];

export const NAK_ERRORS: Record<number, string> = {
	0x00: 'No error',
	0x01: 'Sequence error',
	0x02: 'Unknown command',
	0x03: 'Command error',
	0x04: 'Timeout',
	0x05: 'Data error',
	0x06: 'Busy',
	0x07: 'Data not found',
	0x08: 'Invalid state',
	0x09: 'Battery too low',
	0x0a: 'Unknown motor error',
	0x0b: 'HMI in bootloader',
	0x0c: 'CRC error',
	0x0d: 'Unknown error',
	0x0e: 'Internal battery too low',
	0x0f: 'Battery is charging',
	0x10: 'Authentication failed'
};

const HMI_ERASE_MAGIC = new Uint8Array([0x6b, 0xae, 0x1f, 0xe4]);

export interface ParsedFrame {
	cmdId: number;
	length: number;
	data: Uint8Array;
	checksumOk: boolean;
}

export interface NakError {
	originalCmd: number;
	code: number;
	message: string;
}

export type CommandResult =
	| { ok: true; data: Uint8Array; cmdId?: number }
	| { ok: false; error: NakError | string };

/** Encode a command as one or more 64-byte HID reports (continuations carry no DLE STX header). */
export function buildReports(cmdId: number, data: Uint8Array = new Uint8Array()): Uint8Array<ArrayBuffer>[] {
	const lengthLo = data.length & 0xff;
	const lengthHi = (data.length >> 8) & 0xff;
	let checksum = (cmdId + lengthLo + lengthHi) & 0xff;
	for (const b of data) checksum = (checksum + b) & 0xff;

	const raw = new Uint8Array(3 + data.length + 1);
	raw[0] = cmdId;
	raw[1] = lengthLo;
	raw[2] = lengthHi;
	raw.set(data, 3);
	raw[raw.length - 1] = checksum;

	const stuffed: number[] = [DLE, STX];
	for (const b of raw) {
		if (b === DLE) stuffed.push(DLE);
		stuffed.push(b);
	}

	const reports: Uint8Array<ArrayBuffer>[] = [];
	for (let i = 0; i < stuffed.length; i += REPORT_SIZE) {
		const report = new Uint8Array(REPORT_SIZE);
		report.set(stuffed.slice(i, i + REPORT_SIZE));
		reports.push(report);
	}
	return reports;
}

/** Largest payload we'll believe; anything bigger means we've lost sync. */
const MAX_FRAME_LENGTH = 4096;

/**
 * Reassembles frames from HID input reports. A frame starts with DLE STX; if its declared
 * length doesn't fit in one report, the rest arrives in following reports without a header.
 * DLE stuffing state carries across report boundaries.
 */
export class FrameAssembler {
	private buf: number[] = [];
	private inFrame = false;
	private pendingDle = false;

	reset() {
		this.buf = [];
		this.inFrame = false;
		this.pendingDle = false;
	}

	/** Feed one input report; returns a frame once one is complete. */
	push(report: Uint8Array): ParsedFrame | null {
		let i = 0;
		// A header can only appear at a report boundary when we're not mid-escape.
		if (!this.pendingDle && report[0] === DLE && report[1] === STX) {
			this.reset();
			this.inFrame = true;
			i = 2;
		} else if (!this.inFrame) {
			return null;
		}

		for (; i < report.length; i++) {
			const b = report[i];
			if (this.pendingDle) {
				this.pendingDle = false;
				if (b !== DLE) {
					// A lone DLE isn't valid inside a frame — drop it and resync on the next header.
					this.reset();
					return null;
				}
				this.buf.push(DLE);
			} else if (b === DLE) {
				this.pendingDle = true;
			} else {
				this.buf.push(b);
			}

			if (this.buf.length >= 3) {
				const length = this.buf[1] | (this.buf[2] << 8);
				if (length > MAX_FRAME_LENGTH) {
					this.reset();
					return null;
				}
				if (this.buf.length >= 3 + length + 1) return this.finish(length);
			}
		}
		return null;
	}

	private finish(length: number): ParsedFrame {
		const cmdId = this.buf[0];
		const payload = new Uint8Array(this.buf.slice(3, 3 + length));
		const csRecv = this.buf[3 + length];
		let csCalc = (cmdId + this.buf[1] + this.buf[2]) & 0xff;
		for (const b of payload) csCalc = (csCalc + b) & 0xff;
		this.reset();
		return { cmdId, length, data: payload, checksumOk: csRecv === csCalc };
	}
}

/** Commands the raw console refuses to send: they crash the display or touch its firmware. */
export const BLOCKED_COMMANDS: Record<number, string> = {
	0x1c: 'System operation — crashed the display when probed',
	0xf8: 'Flash read (bootloader)',
	0xf9: 'Flash read (bootloader)',
	0xfa: 'Flash erase — can brick the display',
	0xfb: 'Flash write — can brick the display',
	0xfc: 'Flash write — can brick the display',
	0xfd: 'Factory test mode'
};

export interface SendOptions {
	/** Response command IDs to accept besides the request's own and NAK (0xFF). */
	accept?: number[];
	timeoutMs?: number;
}

export const isWebHidSupported = () => typeof navigator !== 'undefined' && 'hid' in navigator;

async function findAuthorizedDevice(): Promise<HIDDevice | undefined> {
	if (!isWebHidSupported()) return undefined;
	const devices = await navigator.hid.getDevices();
	return devices.find((d) => d.vendorId === VID && d.productId === PID);
}

export function errorMessage(error: NakError | string): string {
	return typeof error === 'string' ? error : error.message;
}

/** The NAK code, if a failed result was a NAK from the device. */
export function nakCode(result: CommandResult): number | null {
	return !result.ok && typeof result.error !== 'string' ? result.error.code : null;
}

export class DaytonDevice {
	private device: HIDDevice | null = null;
	private responseQueue: ParsedFrame[] = [];
	private waitResolve: ((frame: ParsedFrame) => void) | null = null;
	private assembler = new FrameAssembler();
	/** Commands run strictly one at a time; each waits for the previous one to settle. */
	private lock: Promise<unknown> = Promise.resolve();
	timeoutMs = 2000;

	get connected(): boolean {
		return this.device !== null && this.device.opened;
	}

	get deviceInfo(): { productName?: string; serialNumber?: string } | null {
		if (!this.device) return null;
		return {
			productName: this.device.productName,
			serialNumber: this.device.serialNumber
		};
	}

	async connect(): Promise<void> {
		const devices = await navigator.hid.requestDevice({
			filters: [{ vendorId: VID, productId: PID }]
		});
		if (devices.length === 0) throw new Error('No TCDW2 device selected');
		await this.attach(devices[0]);
	}

	/** Re-open a device the user has already granted access to. Returns false if none is available. */
	async reconnect(): Promise<boolean> {
		const dev = await findAuthorizedDevice();
		if (!dev) return false;
		await this.attach(dev);
		return true;
	}

	/** Revoke the browser's permission to access the device. */
	async forget(): Promise<void> {
		const dev = this.device ?? (await findAuthorizedDevice());
		this.disconnect();
		await dev?.forget?.();
	}

	isDevice(dev: HIDDevice): boolean {
		return dev === this.device;
	}

	private async attach(dev: HIDDevice): Promise<void> {
		if (this.device && this.device !== dev) this.disconnect();
		this.device = dev;
		if (!dev.opened) await dev.open();
		dev.removeEventListener('inputreport', this.onInputReport);
		dev.addEventListener('inputreport', this.onInputReport);
	}

	private onInputReport = (e: HIDInputReportEvent) => {
		const report = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
		const frame = this.assembler.push(report);
		if (!frame) return;
		if (this.waitResolve) {
			const resolve = this.waitResolve;
			this.waitResolve = null;
			resolve(frame);
		} else {
			this.responseQueue.push(frame);
		}
	};

	disconnect(): void {
		this.device?.removeEventListener('inputreport', this.onInputReport);
		if (this.device?.opened) this.device.close();
		this.device = null;
		this.responseQueue = [];
		this.waitResolve = null;
		this.assembler.reset();
	}

	private async waitForResponse(timeoutMs = this.timeoutMs): Promise<ParsedFrame | null> {
		if (this.responseQueue.length > 0) return this.responseQueue.shift()!;
		return new Promise<ParsedFrame | null>((resolve) => {
			const timer = setTimeout(() => {
				this.waitResolve = null;
				resolve(null);
			}, timeoutMs);
			this.waitResolve = (frame) => {
				clearTimeout(timer);
				resolve(frame);
			};
		});
	}

	/**
	 * Send a command and wait for its reply. Replies are matched to the request: stale frames
	 * from earlier timed-out commands are discarded rather than returned as this one's answer.
	 */
	sendCommand(
		cmdId: number,
		data: Uint8Array = new Uint8Array(),
		opts: SendOptions = {}
	): Promise<CommandResult> {
		const run = () => this.exchange(cmdId, data, opts);
		const result = this.lock.then(run, run);
		this.lock = result.catch(() => undefined);
		return result;
	}

	private async exchange(cmdId: number, data: Uint8Array, opts: SendOptions): Promise<CommandResult> {
		if (!this.device?.opened) return { ok: false, error: 'Device not connected' };
		// Anything still queued belongs to an earlier exchange.
		this.responseQueue = [];
		try {
			for (const report of buildReports(cmdId, data)) await this.device.sendReport(0x00, report);
		} catch {
			return { ok: false, error: 'USB write failed' };
		}

		const accept = new Set([cmdId, ...(opts.accept ?? [])]);
		const deadline = Date.now() + (opts.timeoutMs ?? this.timeoutMs);
		for (;;) {
			const remaining = deadline - Date.now();
			const resp = remaining > 0 ? await this.waitForResponse(remaining) : null;
			if (!resp) return { ok: false, error: 'Timeout — no response' };
			if (resp.cmdId === 0xff) {
				// Ignore NAKs that clearly belong to a different command.
				if (resp.data.length >= 1 && !accept.has(resp.data[0])) continue;
				const code = resp.data.length >= 2 ? resp.data[1] : 0xff;
				return {
					ok: false,
					error: {
						originalCmd: resp.data[0],
						code,
						message: NAK_ERRORS[code] ?? `Unknown error 0x${code.toString(16)}`
					}
				};
			}
			if (accept.has(resp.cmdId)) return { ok: true, data: resp.data, cmdId: resp.cmdId };
		}
	}

	/** Send a command and keep any extra reply frames that arrive shortly after the first. */
	async sendCollect(cmdId: number, data: Uint8Array = new Uint8Array(), settleMs = 300) {
		const first = await this.sendCommand(cmdId, data);
		if (!first.ok) return { first, extra: [] as ParsedFrame[] };
		await sleep(settleMs);
		const extra = this.responseQueue.splice(0);
		return { first, extra };
	}

	async readHmiInfo(infoType: number): Promise<Uint8Array | null> {
		const result = await this.sendCommand(0x01, new Uint8Array([infoType]));
		if (!result.ok) return null;
		return result.data.length > 1 ? result.data.slice(1) : null;
	}

	async readMotorInfo(subCmd: number): Promise<Uint8Array | null> {
		const result = await this.sendCommand(0x18, new Uint8Array([subCmd]));
		if (!result.ok) return null;
		return result.data.length > 1 ? result.data.slice(1) : null;
	}

	async readDriveParam(subCmd: number): Promise<Uint8Array | null> {
		const result = await this.sendCommand(0x20, new Uint8Array([subCmd]));
		if (!result.ok) return null;
		return result.data.length > 1 ? result.data.slice(1) : null;
	}

	async eraseHmiInfo(infoType: number): Promise<CommandResult> {
		const data = new Uint8Array(1 + HMI_ERASE_MAGIC.length);
		data[0] = infoType;
		data.set(HMI_ERASE_MAGIC, 1);
		return this.sendCommand(0x08, data);
	}

	async writeHmiInfo(infoType: number, value: Uint8Array): Promise<CommandResult> {
		const data = new Uint8Array(1 + value.length);
		data[0] = infoType;
		data.set(value, 1);
		return this.sendCommand(0x08, data);
	}

	async writeDriveParam(subCmd: number, value: Uint8Array): Promise<CommandResult> {
		const data = new Uint8Array(1 + value.length);
		data[0] = subCmd;
		data.set(value, 1);
		return this.sendCommand(0x21, data);
	}

	async writeMotorInfo(subCmd: number, value: Uint8Array): Promise<CommandResult> {
		const data = new Uint8Array(1 + value.length);
		data[0] = subCmd;
		data.set(value, 1);
		return this.sendCommand(0x1d, data);
	}

	async writeSpeedClass(speedClass: string): Promise<CommandResult> {
		const encoded = new TextEncoder().encode(speedClass);
		const padded = new Uint8Array(8);
		padded.set(encoded);
		const erase = await this.eraseHmiInfo(0x05);
		if (!erase.ok) return erase;
		await sleep(200);
		const write = await this.writeHmiInfo(0x05, padded);
		return write;
	}

	async writeCircumference(valueMm: number): Promise<CommandResult> {
		const bytes = new Uint8Array(2);
		bytes[0] = valueMm & 0xff;
		bytes[1] = (valueMm >> 8) & 0xff;
		return this.writeMotorInfo(0x05, bytes);
	}

	async readCircumference(): Promise<number | null> {
		const data = await this.readMotorInfo(0x05);
		if (!data || data.length < 2) return null;
		return data[0] | (data[1] << 8);
	}

	async readMotorSpeedLimit(): Promise<number | null> {
		const data = await this.readMotorInfo(0x06);
		if (!data || data.length < 2) return null;
		return (data[0] | (data[1] << 8)) / 10;
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise((r) => setTimeout(r, ms));
}

export function hexString(data: Uint8Array): string {
	return Array.from(data)
		.map((b) => b.toString(16).padStart(2, '0'))
		.join(' ');
}

export function decodeString(data: Uint8Array): string {
	const end = data.indexOf(0);
	const trimmed = end >= 0 ? data.slice(0, end) : data;
	return new TextDecoder().decode(trimmed);
}

export function le16(data: Uint8Array, offset = 0): number {
	return data[offset] | (data[offset + 1] << 8);
}
