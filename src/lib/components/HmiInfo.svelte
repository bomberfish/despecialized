<script lang="ts">
	import { app } from '#lib/state.svelte';
	import { hexString, decodeString, SPEED_CLASSES } from '#lib/dayton';
	import { Button, Card, Select } from 'm3-svelte';

	let selectedClass = $state('');
	let writing = $state(false);

	const HMI_TYPES = [
		{ type: 0x00, label: 'HMI Serial (binary)' },
		{ type: 0x01, label: 'HW Version' },
		{ type: 0x02, label: 'Bike Serial' },
		{ type: 0x03, label: 'HMI Serial' },
		{ type: 0x04, label: 'Model Year' },
		{ type: 0x05, label: 'Speed Limit String' },
		{ type: 0x07, label: 'Unknown (0x07)' },
		{ type: 0x08, label: 'Timestamp (0x08)' },
		{ type: 0x09, label: 'Unknown (0x09)' },
		{ type: 0x0a, label: 'Protocol Versions' },
		{ type: 0x0b, label: 'Category' },
		{ type: 0x0c, label: 'Flag (0x0C)' },
		{ type: 0x0d, label: 'Activation Flag' },
		{ type: 0x0e, label: 'Flag (0x0E)' },
		{ type: 0x0f, label: 'Flag (0x0F)' }
	];

	interface HmiEntry {
		type: number;
		label: string;
		raw: Uint8Array | null;
		decoded: string;
	}

	let entries = $state<HmiEntry[]>([]);
	let loaded = $state(false);

	async function readAll() {
		if (!app.device.connected) return;
		app.busy = true;
		entries = [];

		for (const { type, label } of HMI_TYPES) {
			const data = await app.device.readHmiInfo(type);
			let decoded = '';
			if (data) {
				if ([0x01, 0x02, 0x03, 0x04, 0x05, 0x0b].includes(type)) {
					decoded = decodeString(data);
				} else if (type === 0x0a && data.length >= 2) {
					decoded = `BLE: ${data[0]} (0x${data[0].toString(16)}), USB: ${data[1]} (0x${data[1].toString(16)})`;
				} else if (type === 0x0d) {
					decoded = data[0] ? 'Activated' : 'Not activated';
				} else {
					decoded = hexString(data);
				}
			}
			entries.push({ type, label, raw: data, decoded });
		}

		loaded = true;
		app.busy = false;
		app.log('success', 'HMI info read complete');
	}

	async function writeSpeed() {
		if (!selectedClass || writing) return;
		writing = true;
		app.log('cmd', `Writing speed class: ${selectedClass}`);

		const result = await app.device.writeSpeedClass(selectedClass);
		if (result.ok) {
			app.log('success', `Speed class set to ${selectedClass}`);
			await readAll();
		} else {
			const msg = typeof result.error === 'string' ? result.error : result.error.message;
			app.log('error', `Write failed: ${msg}`);
		}
		writing = false;
	}
</script>

<div class="page">
	<div class="page-header">
		<h1 class="page-title">HMI Info</h1>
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
			<div class="empty">Click "Read All" to load HMI info.</div>
		</Card>
	{:else}
		<div class="table-card">
			<Card variant="filled">
				<table>
					<thead>
						<tr>
							<th>Type</th>
							<th>Field</th>
							<th>Value</th>
							<th>Raw</th>
						</tr>
					</thead>
					<tbody>
						{#each entries as entry}
							<tr>
								<td class="mono">0x{entry.type.toString(16).padStart(2, '0')}</td>
								<td>{entry.label}</td>
								<td class="mono">{entry.decoded || '—'}</td>
								<td class="mono raw">{entry.raw ? hexString(entry.raw) : '—'}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</Card>
		</div>

		<Card variant="outlined">
			<div class="write-section">
				<h3>Write Speed Class</h3>
				<p>Change the HMI speed limit string. Requires erase-before-write.</p>
				<div class="write-row">
					<select bind:value={selectedClass}>
						<option value="">Select class...</option>
						{#each SPEED_CLASSES as cls}
							<option value={cls}>{cls}</option>
						{/each}
					</select>
					<Button
						variant="filled"
						onclick={writeSpeed}
						disabled={!selectedClass || writing}
					>
						{writing ? 'Writing...' : 'Write'}
					</Button>
				</div>
			</div>
		</Card>
	{/if}
</div>

<style>
	.page {
		max-width: 960px;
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

	.table-card {
		margin-bottom: 1.5rem;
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
		max-width: 300px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.write-section {
		padding: 1.25rem;
	}

	.write-section h3 {
		@apply --m3-title-medium;
		margin: 0 0 0.25rem;
	}

	.write-section p {
		@apply --m3-body-small;
		color: var(--m3c-on-surface-variant);
		margin: 0 0 1rem;
	}

	.write-row {
		display: flex;
		gap: 0.75rem;
		align-items: center;
	}

	select {
		@apply --m3-body-large;
		background: var(--m3c-surface-container-highest);
		color: var(--m3c-on-surface);
		border: 1px solid var(--m3c-outline);
		border-radius: 0.5rem;
		padding: 0.5rem 1rem;
		cursor: pointer;
	}
</style>
