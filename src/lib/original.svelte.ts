/**
 * The bike's original (factory) wheel circumference, remembered per bike.
 *
 * Every unlock calculation is relative to this value, and it's what "restore" writes back,
 * so it must be the real original — not whatever the bike happens to report right now.
 */

/** Common Turbo factory value, used only when nothing is known about the bike. */
export const DEFAULT_CIRCUMFERENCE = 2150;
/** Writes outside this range are refused (same bounds as tools/usb/usb_speed_tool.py). */
export const CIRC_MIN = 500;
export const CIRC_MAX = 3000;

export interface OriginalRecord {
	mm: number;
	/** 'first-read' = what the bike reported the first time we saw it; 'user' = typed in. */
	source: 'first-read' | 'user';
	/** The user has confirmed they wrote this value down. */
	confirmed: boolean;
	recordedAt: string;
}

const STORAGE_KEY = 'despecialized.originals';

function load(): Record<string, OriginalRecord> {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) return JSON.parse(raw);
	} catch {
		// Storage unavailable or corrupt.
	}
	return {};
}

const records = $state<Record<string, OriginalRecord>>(load());

$effect.root(() => {
	$effect(() => {
		const snapshot = JSON.stringify(records);
		try {
			localStorage.setItem(STORAGE_KEY, snapshot);
		} catch {
			// Ignore — the on-screen reminder to write it down covers this.
		}
	});
});

export const isValidCirc = (mm: number) => Number.isInteger(mm) && mm >= CIRC_MIN && mm <= CIRC_MAX;

export function getOriginal(bikeKey: string): OriginalRecord | undefined {
	return records[bikeKey];
}

/** Remember the first circumference we ever read from a bike. Never overwrites. */
export function recordFirstRead(bikeKey: string, mm: number) {
	if (records[bikeKey] || !isValidCirc(mm)) return;
	records[bikeKey] = {
		mm,
		source: 'first-read',
		confirmed: false,
		recordedAt: new Date().toISOString()
	};
}

export function setOriginal(bikeKey: string, mm: number) {
	records[bikeKey] = { mm, source: 'user', confirmed: false, recordedAt: new Date().toISOString() };
}

export function confirmOriginal(bikeKey: string, confirmed = true) {
	const r = records[bikeKey];
	if (r) r.confirmed = confirmed;
}
