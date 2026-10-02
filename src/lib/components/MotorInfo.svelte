<script lang="ts">
	import { app } from '#lib/state.svelte';
	import { hexString, decodeString, le16, ORIGINAL_CIRCUMFERENCE } from '#lib/dayton';
	import { Button, Card } from 'm3-svelte';

	const MOTOR_SUBS = [
		{ sub: 0x00, label: 'Motor status', readonly: true },
		{ sub: 0x01, label: 'Motor config', readonly: false },
		{ sub: 0x02, label: 'Motor serial', readonly: true },
		{ sub: 0x03, label: 'Firmware ID', readonly: true },
		{ sub: 0x04, label: 'Motor type/flags', readonly: true },
		{ sub: 0x05, label: 'Wheel circumference', readonly: false },
		{ sub: 0x06, label: 'Motor speed limit', readonly: true },
		{ sub: 0x07, label: 'Calibration data 1', readonly: false },
		{ sub: 0x08, label: 'Calibration data 2', readonly: false },
		{ sub: 0x09, label: 'Config values', readonly: false },
		{ sub: 0x0a, label: 'Config 2', readonly: false },
		{ sub: 0x0b, label: 'Flag', readonly: false },
		{ sub: 0x0c, label: 'Flag', readonly: true },
		{ sub: 0x0d, label: 'Odometer/counters', readonly: true },
		{ sub: 0x0e, label: 'Config 3', readonly: true }
	];

	interface MotorEntry {
		sub: number;
		label: string;
		readonly: boolean;
		raw: Uint8Array | null;
		decoded: string;
	}

	let entries = $state<MotorEntry[]>([]);
	let loaded = $state(false);

	function decodeMotorSub(sub: number, data: Uint8Array): string {
		if ([0x02, 0x03].includes(sub)) return decodeString(data);
		if (sub === 0x05 && data.length >= 2) {
			const mm = le16(data);
			const modified = mm !== ORIGINAL_CIRCUMFERENCE;
			return `${mm}mm${modified ? ` (original: ${ORIGINAL_CIRCUMFERENCE}mm)` : ''}`;
		}
		if (sub === 0x06 && data.length >= 2) {
			const val = le16(data);
			const kmh = val / 10;
			return `${val} = ${kmh.toFixed(1)} km/h (${(kmh / 1.60934).toFixed(1)} mph)`;
		}
		if (sub === 0x0d && data.length >= 8) {
			const vals: string[] = [];
			for (let i = 0; i + 3 < data.length; i += 4) {
				vals.push(String(data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24)));
			}
			return vals.join(', ');
		}
		return Array.from(data).join(', ');
	}

	async function readAll() {
		if (!app.device.connected) return;
		app.busy = true;
		entries = [];

		for (const { sub, label, readonly } of MOTOR_SUBS) {
			const data = await app.device.readMotorInfo(sub);
			entries.push({
				sub,
				label,
				readonly,
				raw: data,
				decoded: data ? decodeMotorSub(sub, data) : '—'
			});
		}

		loaded = true;
		app.busy = false;
		app.log('success', 'Motor info read complete');
	}
</script>

<div class="page">
	<div class="page-header">
		<h1 class="page-title">Motor Info</h1>
		<Button variant="tonal" onclick={readAll} disabled={!app.connected}>
			<span class="material-symbols-outlined">refresh</span>
			Read All
		</Button>
	</div>

	{#if !app.connected}
		<Card variant="outlined">
			<div class="empty">Connect a device first.</div>
		</Card>
	{:else if !loaded}
		<Card variant="outlined">
			<div class="empty">Click "Read All" to load motor info.</div>
		</Card>
	{:else}
		<Card variant="filled">
			<table>
				<thead>
					<tr>
						<th>Sub</th>
						<th>Field</th>
						<th>R/W</th>
						<th>Value</th>
						<th>Raw</th>
					</tr>
				</thead>
				<tbody>
					{#each entries as entry}
						<tr>
							<td class="mono">0x{entry.sub.toString(16).padStart(2, '0')}</td>
							<td>{entry.label}</td>
							<td>
								<span class="rw-badge" class:writable={!entry.readonly}>
									{entry.readonly ? 'R' : 'R/W'}
								</span>
							</td>
							<td class="mono">{entry.decoded}</td>
							<td class="mono raw">{entry.raw ? hexString(entry.raw) : '—'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</Card>
	{/if}
</div>

<style>
	.page {
		max-width: 1100px;
	}

	.page-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 1.5rem;
	}

	.page-title {
		@apply --m3-headline-medium;
		color: var(--m3c-on-surface);
		margin: 0;
	}

	.empty {
		padding: 2rem;
		text-align: center;
		@apply --m3-body-large;
		color: var(--m3c-on-surface-variant);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		@apply --m3-body-medium;
	}

	th {
		text-align: left;
		padding: 0.75rem 1rem;
		@apply --m3-label-large;
		color: var(--m3c-on-surface-variant);
		border-bottom: 1px solid var(--m3c-outline-variant);
	}

	td {
		padding: 0.5rem 1rem;
		border-bottom: 1px solid var(--m3c-outline-variant);
		color: var(--m3c-on-surface);
	}

	tr:last-child td {
		border-bottom: none;
	}

	.mono {
		font-family: 'JetBrains Mono', 'SF Mono', 'Fira Code', monospace;
		font-size: 0.8125rem;
	}

	.raw {
		color: var(--m3c-on-surface-variant);
		max-width: 250px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.rw-badge {
		@apply --m3-label-small;
		padding: 2px 6px;
		border-radius: 4px;
		background: var(--m3c-surface-container-highest);
		color: var(--m3c-on-surface-variant);
	}

	.rw-badge.writable {
		background: var(--m3c-primary-container);
		color: var(--m3c-on-primary-container);
	}
</style>
