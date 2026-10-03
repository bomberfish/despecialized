import {
	argbFromHex,
	hexFromArgb,
	Hct,
	SchemeExpressive,
	SchemeFidelity,
	SchemeMonochrome,
	SchemeNeutral,
	SchemeTonalSpot,
	SchemeVibrant,
	TonalPalette,
	type DynamicScheme
} from '@ktibow/material-color-utilities-nightly';
import { colors } from 'm3-svelte/etc/colors';
import type { SchemeVariant, Settings } from './settings.svelte';

const SCHEMES: Record<SchemeVariant, typeof SchemeTonalSpot> = {
	fidelity: SchemeFidelity,
	tonalspot: SchemeTonalSpot,
	vibrant: SchemeVibrant,
	expressive: SchemeExpressive,
	neutral: SchemeNeutral,
	monochrome: SchemeMonochrome
};

export const VARIANT_LABELS: Record<SchemeVariant, string> = {
	fidelity: 'Fidelity',
	tonalspot: 'Tonal spot',
	vibrant: 'Vibrant',
	expressive: 'Expressive',
	neutral: 'Neutral',
	monochrome: 'Monochrome'
};

export const DEFAULT_ACCENT = '#da291c';

export const ACCENT_PRESETS = [
	{ name: 'Red', hex: DEFAULT_ACCENT },
	{ name: 'Orange', hex: '#f4511e' },
	{ name: 'Amber', hex: '#ffb300' },
	{ name: 'Green', hex: '#43a047' },
	{ name: 'Teal', hex: '#00897b' },
	{ name: 'Blue', hex: '#1e88e5' },
	{ name: 'Violet', hex: '#7e57c2' },
	{ name: 'Pink', hex: '#d81b60' }
];

type Tokens = Record<string, number>;

function schemeTokens(scheme: DynamicScheme): Tokens {
	const tokens: Tokens = {};
	for (const c of colors) tokens[c.name] = c.getArgb(scheme);
	return tokens;
}

/** Push the primary role toward the raw seed color instead of Material's softened tones. */
function applyVivid(tokens: Tokens, seed: Hct, isDark: boolean) {
	const accent = TonalPalette.fromHueAndChroma(seed.hue, Math.max(seed.chroma, 48));
	const tint = TonalPalette.fromHueAndChroma(seed.hue, Math.min(seed.chroma, 40));
	const t = (p: TonalPalette, tone: number) => p.tone(tone);
	if (isDark) {
		tokens.primary = t(accent, 52);
		tokens.on_primary = t(accent, 100);
		tokens.on_on_primary = t(accent, 30);
		tokens.primary_container = t(accent, 25);
		tokens.on_primary_container = t(accent, 90);
		tokens.inverse_primary = t(accent, 40);
		tokens.secondary_container = t(tint, 22);
		tokens.on_secondary_container = t(tint, 90);
		tokens.primary_container_subtle = t(tint, 15);
		tokens.on_primary_container_subtle = t(accent, 85);
	} else {
		tokens.primary = t(accent, 42);
		tokens.on_primary = t(accent, 100);
		tokens.on_on_primary = t(accent, 30);
		tokens.primary_container = t(accent, 90);
		tokens.on_primary_container = t(accent, 20);
		tokens.inverse_primary = t(accent, 75);
	}
}

/**
 * Swap the dark surface ramp for an almost-black one. The tones come from the active scheme's
 * own neutral palettes, so each color style keeps its character (Neutral stays near-grey,
 * Vibrant/Expressive carry more tint, Monochrome is pure grey) — just much darker.
 */
function applyPureBlack(tokens: Tokens, scheme: DynamicScheme) {
	const n = scheme.neutralPalette;
	const nv = scheme.neutralVariantPalette;
	Object.assign(tokens, {
		surface: n.tone(2),
		surface_dim: n.tone(2),
		surface_bright: n.tone(18),
		surface_container_lowest: n.tone(0),
		surface_container_low: n.tone(4),
		surface_container: n.tone(7),
		surface_container_high: n.tone(10),
		surface_container_highest: n.tone(14),
		surface_variant: nv.tone(14),
		background: n.tone(2)
	});
}

export function buildTheme(s: Settings, isDark: boolean): Tokens {
	let seed: Hct;
	try {
		seed = Hct.fromInt(argbFromHex(s.seedColor));
	} catch {
		seed = Hct.fromInt(argbFromHex(DEFAULT_ACCENT));
	}
	const Scheme = SCHEMES[s.variant] ?? SchemeNeutral;
	const scheme = new Scheme(seed, isDark, s.contrast, '2025');
	const tokens = schemeTokens(scheme);
	if (s.vividAccent && s.variant !== 'monochrome') applyVivid(tokens, seed, isDark);
	if (isDark && s.pureBlack) applyPureBlack(tokens, scheme);
	return tokens;
}

let styleEl: HTMLStyleElement | undefined;

export function applyTheme(s: Settings, isDark: boolean) {
	const tokens = buildTheme(s, isDark);
	const css = Object.entries(tokens)
		.map(([name, argb]) => `--m3c-${name.replaceAll('_', '-')}: ${hexFromArgb(argb)};`)
		.join('\n');

	if (!styleEl) {
		styleEl = document.createElement('style');
		styleEl.id = 'm3-theme';
		document.head.appendChild(styleEl);
	}
	// Status colors outside the Material palette.
	const status = isDark ? '--ok: #5fd38a; --warn: #ffb85c;' : '--ok: #1b7f3b; --warn: #a15c00;';
	styleEl.textContent = `:root {\ncolor-scheme: ${isDark ? 'dark' : 'light'};\n${status}\n${css}\n}`;

	let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
	if (!meta) {
		meta = document.createElement('meta');
		meta.name = 'theme-color';
		document.head.appendChild(meta);
	}
	meta.content = hexFromArgb(tokens.surface);
}
