<script lang="ts">
	import { Button, SelectOutlined, snackbar } from 'm3-svelte';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { hexString, decodeString, errorMessage, SPEED_CLASSES } from '#lib/dayton.js';
	import { hex2 } from '#lib/format.js';
	import DataPanel from './DataPanel.svelte';

	let { active }: { active: boolean } = $props();

	const HMI_TYPES = [
		{ type: 0x00, label: 'HMI serial (binary)' },
		{ type: 0x01, label: 'Hardware version' },
		{ type: 0x02, label: 'Bike serial' },
		{ type: 0x03, label: 'HMI serial' },
		{ type: 0x04, label: 'Model year' },
		{ type: 0x05, label: 'Speed class' },
		{ type: 0x06, label: 'Extended info (multi-packet)' },
		{ type: 0x07, label: 'Device-specific info' },
		{ type: 0x08, label: 'Timestamp' },
		{ type: 0x09, label: 'System status' },
		{ type: 0x0a, label: 'Protocol versions' },
		{ type: 0x0b, label: 'Category' },
		{ type: 0x0c, label: 'Flag' },
		{ type: 0x0d, label: 'Activation' },
		{ type: 0x0e, label: 'Flag' },
		{ type: 0x0f, label: 'Flag' }
	];

	interface HmiEntry {
		type: number;
		label: string;
		raw: Uint8Array | null;
		decoded: string;
	}

	let entries = $state<HmiEntry[]>([]);
	let loaded = $state(false);
	let selectedClass = $state('');
	let writing = $state(false);

	const currentClass = $derived(entries.find((e) => e.type === 0x05)?.decoded ?? '');

	function decode(type: number, data: Uint8Array): string {
		if ([0x01, 0x02, 0x03, 0x04, 0x05, 0x0b].includes(type)) return decodeString(data);
		if (type === 0x0a && data.length >= 2) return `BLE ${data[0]} · USB ${data[1]}`;
		if (type === 0x0d) return data[0] ? 'Activated' : 'Not activated';
		return hexString(data);
	}

	async function readAll() {
		const next: HmiEntry[] = [];
		for (const { type, label } of HMI_TYPES) {
			const data = await app.device.readHmiInfo(type);
			next.push({ type, label, raw: data, decoded: data ? decode(type, data) : '' });
		}
		entries = next;
		loaded = true;
		app.log('success', 'HMI info read complete');
	}

	async function writeSpeed() {
		if (!selectedClass || writing) return;
		const ok = await confirmAction({
			title: 'Change speed class?',
			message: `The display’s speed class will change from ${currentClass || 'unknown'} to ${selectedClass}.`
		});
		if (!ok) return;

		writing = true;
		app.busy = true;
		app.log('cmd', `Writing speed class: ${selectedClass}`);
		const result = await app.device.writeSpeedClass(selectedClass);
		if (result.ok) {
			app.log('success', `Speed class set to ${selectedClass}`);
			snackbar(`Speed class set to ${selectedClass}`);
			await readAll();
		} else {
			const msg = errorMessage(result.error);
			app.log('error', `Write failed: ${msg}`);
			snackbar(`Write failed: ${msg}`);
		}
		app.busy = false;
		writing = false;
	}
</script>

<DataPanel
	description="Identity and configuration stored in the display."
	{loaded}
	{active}
	onread={readAll}
>
	<table class="data">
		<thead>
			<tr>
				<th>Type</th>
				<th>Field</th>
				<th>Value</th>
				{#if settings.showRaw}<th>Raw</th>{/if}
			</tr>
		</thead>
		<tbody>
			{#each entries as entry (entry.type)}
				<tr>
					<td class="mono muted">{hex2(entry.type)}</td>
					<td>{entry.label}</td>
					<td class="mono">{entry.decoded || '—'}</td>
					{#if settings.showRaw}
						<td class="mono raw" title={entry.raw ? hexString(entry.raw) : ''}
							>{entry.raw ? hexString(entry.raw) : '—'}</td
						>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>

	{#snippet footer()}
		<section class="write">
			<div class="write-text">
				<h3>Speed class</h3>
				<p class="muted">
					Currently <strong>{currentClass || 'unknown'}</strong>. The display erases and rewrites
					this field.
				</p>
			</div>
			<div class="write-row">
				<SelectOutlined
					label="New class"
					bind:value={selectedClass}
					options={[
						{ text: 'Choose…', value: '' },
						...SPEED_CLASSES.map((c) => ({ text: c, value: c }))
					]}
				/>
				<Button
					variant="filled"
					onclick={writeSpeed}
					disabled={!selectedClass || selectedClass === currentClass || writing || app.busy}
				>
					{writing ? 'Writing…' : 'Write'}
				</Button>
			</div>
		</section>
	{/snippet}
</DataPanel>

<style>
	.write {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 1rem;
		padding: 1.25rem 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		border: 1px solid var(--m3c-outline-variant);

		h3 {
			@apply --m3-title-medium;
			margin: 0 0 0.25rem;
		}

		p {
			@apply --m3-body-medium;
			margin: 0;
		}

		strong {
			color: var(--m3c-on-surface);
		}
	}

	.write-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
</style>
