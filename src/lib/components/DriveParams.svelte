<script lang="ts">
	import { Button, Dialog, Icon, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconEdit from '@ktibow/iconset-material-symbols/edit-outline';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage, hexString } from '#lib/dayton.js';
	import { hex2 } from '#lib/format.js';
	import DataPanel from './DataPanel.svelte';

	let { active }: { active: boolean } = $props();

	const READ_ONLY = new Set([0x1b]);

	// Names from Turbo Studio reverse engineering; unlisted subs aren't documented yet.
	const NAMES: Record<number, string> = {
		0x00: 'Assist support',
		0x01: 'Peak power',
		0x02: 'Shuttle mode',
		0x03: 'Over-boost',
		0x04: 'Acceleration response',
		0x05: 'Range extender first',
		0x06: 'Beeper',
		0x07: 'Stealth mode',
		0x0f: 'Current drive mode',
		0x10: 'Speed class values (mph)',
		0x13: 'Bike events log mask',
		0x14: 'Bike events display mask',
		0x17: 'Limp mode'
	};

	// Start from whatever the full device read already fetched.
	let params = $state<Map<number, Uint8Array>>(new Map(app.bike?.driveParams ?? []));
	let loaded = $state(!!app.bike);

	let editSub = $state<number | null>(null);
	let editOpen = $state(false);
	let editValue = $state('');
	let writing = $state(false);

	const rows = $derived([...params.entries()].sort(([a], [b]) => a - b));

	const parsed = $derived.by(() => {
		const parts = editValue.split(',').map((v) => v.trim());
		if (parts.some((p) => p === '')) return null;
		const values = parts.map((v) => (v.toLowerCase().startsWith('0x') ? parseInt(v, 16) : Number(v)));
		return values.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? values : null;
	});

	async function readAll() {
		const next = new Map<number, Uint8Array>();
		for (let sub = 0; sub <= 0x1d; sub++) {
			const data = await app.device.readDriveParam(sub);
			if (data) next.set(sub, data);
		}
		params = next;
		loaded = true;
		app.log('success', `Drive params read — ${next.size} responding`);
	}

	function startEdit(sub: number, current: Uint8Array) {
		editSub = sub;
		editValue = Array.from(current).join(', ');
		editOpen = true;
	}

	async function writeParam() {
		if (editSub === null || !parsed || writing) return;
		const sub = editSub;
		const values = parsed;
		const ok = await confirmAction({
			title: `Write drive parameter ${hex2(sub)}?`,
			message: `New value: [${values.join(', ')}]. Writing incorrect drive parameters can change how the motor behaves.`
		});
		if (!ok) return;

		writing = true;
		app.busy = true;
		app.log('cmd', `Writing drive param ${hex2(sub)}: [${values}]`);
		const result = await app.device.writeDriveParam(sub, new Uint8Array(values));
		if (result.ok) {
			app.log('success', `Drive param ${hex2(sub)} written`);
			snackbar(`Drive parameter ${hex2(sub)} written`);
			editOpen = false;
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
	description="Assist tuning tables. Edit with care."
	{loaded}
	{active}
	onread={readAll}
>
	<table class="data">
		<thead>
			<tr>
				<th>Sub</th>
				<th>Name</th>
				<th>Access</th>
				<th>Values</th>
				{#if settings.showRaw}<th>Hex</th>{/if}
				<th></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as [sub, raw] (sub)}
				{@const writable = !READ_ONLY.has(sub)}
				<tr>
					<td class="mono muted">{hex2(sub)}</td>
					<td class:muted={!NAMES[sub]}>{NAMES[sub] ?? '—'}</td>
					<td>
						<span class="badge" class:accent={writable}>{writable ? 'Read/write' : 'Read'}</span>
					</td>
					<td class="mono">{Array.from(raw).join(', ')}</td>
					{#if settings.showRaw}
						<td class="mono raw" title={hexString(raw)}>{hexString(raw)}</td>
					{/if}
					<td class="edit-cell">
						{#if writable}
							<Button
								variant="text"
								iconType="full"
								onclick={() => startEdit(sub, raw)}
								disabled={app.busy}
								title="Edit {hex2(sub)}"
								aria-label="Edit {hex2(sub)}"
							>
								<Icon icon={iconEdit} />
							</Button>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</DataPanel>

<Dialog
	icon={iconEdit}
	headline="Edit drive parameter {editSub !== null ? hex2(editSub) : ''}"
	bind:open={editOpen}
>
	<div class="edit">
		<p>Comma-separated byte values (0–255). Prefix with 0x for hex.</p>
		<TextFieldOutlined
			label="Values"
			bind:value={editValue}
			error={!parsed}
			enter={writeParam}
			class="mono"
		/>
	</div>
	{#snippet buttons()}
		<Button variant="text">Cancel</Button>
		<Button
			variant="filled"
			type="button"
			onclick={writeParam}
			disabled={!parsed || writing}
		>
			{writing ? 'Writing…' : 'Write'}
		</Button>
	{/snippet}
</Dialog>

<style>
	.edit-cell {
		width: 1%;
		padding-block: 0.25rem;
		text-align: right;
	}

	.edit {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: min(24rem, 70vw);

		p {
			margin: 0;
		}
	}
</style>
