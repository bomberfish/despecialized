<script lang="ts">
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { hexString, decodeString, le16 } from '#lib/dayton.js';
	import { hex2, speed, speedAlt } from '#lib/format.js';
	import DataPanel from './DataPanel.svelte';

	let { active }: { active: boolean } = $props();

	const MOTOR_SUBS = [
		{ sub: 0x00, label: 'Motor status', readonly: true },
		{ sub: 0x01, label: 'Parameters version / config', readonly: false },
		{ sub: 0x02, label: 'Motor serial', readonly: true },
		{ sub: 0x03, label: 'Firmware ID', readonly: true },
		{ sub: 0x04, label: 'Motor type / flags', readonly: true },
		{ sub: 0x05, label: 'Wheel circumference', readonly: false },
		{ sub: 0x06, label: 'Motor speed limit', readonly: true },
		{ sub: 0x07, label: 'Error log mask', readonly: false },
		{ sub: 0x08, label: 'Error display mask', readonly: false },
		{ sub: 0x09, label: 'Motor CRC', readonly: false },
		{ sub: 0x0a, label: 'Gear ratio (low, high)', readonly: false },
		{ sub: 0x0b, label: 'Gear ratio enabled', readonly: false },
		{ sub: 0x0c, label: 'Calibration supported', readonly: true },
		{ sub: 0x0d, label: 'Odometer / counters', readonly: true },
		{ sub: 0x0e, label: 'Config 3', readonly: true }
	];

	interface MotorEntry {
		sub: number;
		label: string;
		readonly: boolean;
		raw: Uint8Array | null;
	}

	let entries = $state<MotorEntry[]>([]);
	let loaded = $state(false);

	function decode(sub: number, data: Uint8Array): string {
		if ([0x02, 0x03].includes(sub)) return decodeString(data);
		if (sub === 0x05 && data.length >= 2) {
			const mm = le16(data);
			return mm === app.originalCirc ? `${mm} mm` : `${mm} mm (original ${app.originalCirc})`;
		}
		if (sub === 0x06 && data.length >= 2) {
			const kmh = le16(data) / 10;
			return `${speed(kmh)} (${speedAlt(kmh)})`;
		}
		if (sub === 0x0d && data.length >= 8) {
			const vals: string[] = [];
			for (let i = 0; i + 3 < data.length; i += 4) {
				vals.push(String((data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24)) >>> 0));
			}
			return vals.join(', ');
		}
		return Array.from(data).join(', ');
	}

	async function readAll() {
		const next: MotorEntry[] = [];
		for (const { sub, label, readonly } of MOTOR_SUBS) {
			next.push({ sub, label, readonly, raw: await app.device.readMotorInfo(sub) });
		}
		entries = next;
		loaded = true;
		app.log('success', 'Motor info read complete');
	}
</script>

<DataPanel description="Values reported by the drive unit." {loaded} {active} onread={readAll}>
	<table class="data">
		<thead>
			<tr>
				<th>Sub</th>
				<th>Field</th>
				<th>Access</th>
				<th>Value</th>
				{#if settings.showRaw}<th>Raw</th>{/if}
			</tr>
		</thead>
		<tbody>
			{#each entries as entry (entry.sub)}
				<tr>
					<td class="mono muted">{hex2(entry.sub)}</td>
					<td>{entry.label}</td>
					<td>
						<span class="badge" class:accent={!entry.readonly}>
							{entry.readonly ? 'Read' : 'Read/write'}
						</span>
					</td>
					<td class="mono">{entry.raw ? decode(entry.sub, entry.raw) : '—'}</td>
					{#if settings.showRaw}
						<td class="mono raw" title={entry.raw ? hexString(entry.raw) : ''}
							>{entry.raw ? hexString(entry.raw) : '—'}</td
						>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
</DataPanel>
