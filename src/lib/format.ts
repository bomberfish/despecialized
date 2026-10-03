import { settings } from './settings.svelte';

const KMH_PER_MPH = 1.60934;

export const toMph = (kmh: number) => kmh / KMH_PER_MPH;

export const unitLabel = () => (settings.speedUnit === 'mph' ? 'mph' : 'km/h');

/** Speed in the user's preferred unit, without the unit suffix. */
export function speedValue(kmh: number, digits = 1): string {
	return (settings.speedUnit === 'mph' ? toMph(kmh) : kmh).toFixed(digits);
}

/** Speed in the preferred unit, with the suffix. */
export function speed(kmh: number, digits = 1): string {
	return `${speedValue(kmh, digits)} ${unitLabel()}`;
}

/** Speed in the other unit, with the suffix — for secondary text. */
export function speedAlt(kmh: number, digits = 1): string {
	return settings.speedUnit === 'mph'
		? `${kmh.toFixed(digits)} km/h`
		: `${toMph(kmh).toFixed(digits)} mph`;
}

export const hex2 = (n: number) => '0x' + n.toString(16).padStart(2, '0');
