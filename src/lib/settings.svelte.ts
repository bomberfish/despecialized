import { DEFAULT_ACCENT } from './theme';

export type ThemeMode = 'dark' | 'light' | 'system';
export type SchemeVariant = 'fidelity' | 'tonalspot' | 'vibrant' | 'expressive' | 'neutral' | 'monochrome';
export type SpeedUnit = 'kmh' | 'mph';

export interface Settings {
	themeMode: ThemeMode;
	seedColor: string;
	variant: SchemeVariant;
	/** Saturated accent colors instead of Material's pastel dark-mode tones. */
	vividAccent: boolean;
	/** Near-black surfaces in dark mode. */
	pureBlack: boolean;
	contrast: number;
	speedUnit: SpeedUnit;
	autoReconnect: boolean;
	autoRead: boolean;
	confirmWrites: boolean;
	responseTimeoutMs: number;
	showRaw: boolean;
	maxLogEntries: number;
	/** Reveals risky service tools: raw command console, motor CRC/gear ratio, limp mode, activation. */
	expertMode: boolean;
	/** The user has read and accepted the speed-unlock disclaimer. */
	unlockDisclaimerAccepted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	themeMode: 'dark',
	seedColor: DEFAULT_ACCENT,
	variant: 'neutral',
	vividAccent: true,
	pureBlack: true,
	contrast: 0,
	speedUnit: 'kmh',
	autoReconnect: true,
	autoRead: true,
	confirmWrites: true,
	responseTimeoutMs: 2000,
	showRaw: true,
	maxLogEntries: 500,
	expertMode: false,
	unlockDisclaimerAccepted: false
};

const STORAGE_KEY = 'despecialized.settings';

function load(): Settings {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
	} catch {
		// Storage unavailable or corrupt — fall back to defaults.
	}
	return { ...DEFAULT_SETTINGS };
}

export const settings = $state<Settings>(load());

export function resetSettings() {
	Object.assign(settings, DEFAULT_SETTINGS);
}

$effect.root(() => {
	$effect(() => {
		const snapshot = JSON.stringify(settings);
		try {
			localStorage.setItem(STORAGE_KEY, snapshot);
		} catch {
			// Ignore — settings just won't persist.
		}
	});
});
