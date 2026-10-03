/**
 * Which bikes Despecialized is expected to work with.
 *
 * Only one bike has actually been tested. Everything else is inferred from which models
 * Specialized and its retailers list for each display part, so treat it as a guide.
 */

export type CompatStatus = 'tested' | 'expected' | 'maybe' | 'unsupported';

export interface CompatGroup {
	status: CompatStatus;
	title: string;
	display: string;
	summary: string;
	models: { name: string; years?: string; note?: string }[];
}

export const TESTED_BIKE = '2026 Turbo Vado 2 5.0';

export const COMPAT_GROUPS: CompatGroup[] = [
	{
		status: 'tested',
		title: 'Tested',
		display: 'MasterMind TCD-W 2',
		summary: 'Developed and verified on this bike.',
		models: [{ name: 'Turbo Vado 2 5.0', years: '2026' }]
	},
	{
		status: 'expected',
		title: 'Should work',
		display: 'MasterMind TCD-W 2 (stem-mounted colour display)',
		summary:
			'These bikes ship with the same TCD-W 2 display, so they should behave the same — but they haven’t been tested, and motors, firmware and speed classes differ between models and regions.',
		models: [
			{ name: 'Turbo Vado (Gen 2 / Vado 2)', years: '2022–2026', note: 'All trims, incl. IGH and step-through' },
			{ name: 'Turbo Como (Gen 2)', years: '2022 onwards' },
			{ name: 'Turbo Tero', years: '2022 onwards' },
			{ name: 'Turbo Tero X', years: '2022 onwards' },
			{ name: 'Turbo Porto', years: '2025' }
		]
	},
	{
		status: 'maybe',
		title: 'Might work',
		display: 'MasterMind TCU 2 (top-tube integrated display)',
		summary:
			'The TCU 2 is a close relative of the TCD-W 2 with the same USB-C port, so it may speak the same protocol. Its port can be hard to reach while it’s mounted, so you might have to detach the unit from the top tube to plug in. It may also use a different USB ID and not appear in the device picker.',
		models: [
			{ name: 'Turbo Levo 3' },
			{ name: 'Turbo Levo SL 2', note: 'Incl. S-Works' },
			{ name: 'Turbo Kenevo SL 2', note: 'Incl. S-Works' },
			{ name: 'Turbo Creo 2', note: 'Incl. S-Works' }
		]
	},
	{
		status: 'unsupported',
		title: 'Not supported',
		display: 'Older displays',
		summary: 'These use different hardware and won’t be detected.',
		models: [
			{ name: 'Original Turbo Connect Display (TCD-W, Gen 1)', note: 'Not compatible with the TCD-W 2' },
			{ name: 'MasterMind TCD with fixed 2.2" LCD' },
			{ name: 'Original Turbo Connect Unit (TCU, non-MasterMind)' }
		]
	}
];

export const COMPAT_SOURCES = [
	{
		label: 'MasterMind TCD-W 2 fitment list (Ciclisport)',
		href: 'https://www.ciclisport.com/components/e-bike-parts/specialized-mastermind-wired-turbo-connect-display-tcd-w-2-with-full-color-tft-screen-for-gen2-vado-or-como-bike__39538'
	},
	{
		label: 'MasterMind TCU 2 fitment list (Mornington & Berwick Cycles)',
		href: 'https://www.bamcycles.com.au/specialized-mastermind-turbo-connect-display-unit.html'
	},
	{
		label: 'Porto stem mount for the TCD-W 2 (The Bike Factory)',
		href: 'https://www.thebikefactory.co.uk/shop/components/sub/manufacturer-specific/specialized-stm-sub-porto-stem-mastermind-tcd-w-2-display-stem-mount-101916639/option/'
	}
];
