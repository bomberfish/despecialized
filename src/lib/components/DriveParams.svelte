<script lang="ts">
	import { app } from '#lib/state.svelte';
	import { hexString } from '#lib/dayton';
	import { Button, Card, Dialog } from 'm3-svelte';

	interface DriveEntry {
		sub: number;
		raw: Uint8Array | null;
		writable: boolean;
	}

	let entries = $state<DriveEntry[]>([]);
	let loaded = $state(false);
	let editSub = $state<number | null>(null);
	let editValue = $state('');
	let writing = $state(false);

	async function readAll() {
		if (!app.device.connected) return;
		app.busy = true;
		entries = [];

		for (let sub = 0; sub <= 0x1d; sub++) {
			const data = await app.device.readDriveParam(sub);
			entries.push({ sub, raw: data, writable: sub !== 0x1b });
		}

		loaded = true;
		app.busy = false;
		app.log('success', `Drive params read — ${entries.filter((e) => e.raw).length} responding`);
	}

	function startEdit(sub: number, current: Uint8Array) {
		editSub = sub;
		editValue = Array.from(current).join(', ');
	}

	async function writeParam() {
		if (editSub === null || writing) return;
		writing = true;

		const values = editValue
			.split(',')
			.map((v) => parseInt(v.trim(), v.trim().startsWith('0x') ? 16 : 10));
		if (values.some(isNaN)) {
			app.log('error', 'Invalid values — use comma-separated numbers');
			writing = false;
			return;
		}

		app.log('cmd', `Writing drive param 0x${editSub.toString(16).padStart(2, '0')}: [${values}]`);
		const result = await app.device.writeDriveParam(editSub, new Uint8Array(values));
		if (result.ok) {
			app.log('success', 'Drive param written');
			editSub = null;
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
		<h1 class="page-title">Drive Parameters</h1>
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
			<div class="empty">Click "Read All" to load drive parameters.</div>
		</Card>
	{:else}
		<Card variant="filled">
			<table>
				<thead>
					<tr>
						<th>Sub</th>
						<th>R/W</th>
						<th>Decimal</th>
						<th>Hex</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					{#each entries as entry}
						{#if entry.raw}
							<tr>
								<td class="mono">0x{entry.sub.toString(16).padStart(2, '0')}</td>
								<td>
									<span class="rw-badge" class:writable={entry.writable}>
										{entry.writable ? 'R/W' : 'R'}
									</span>
								</td>
								<td class="mono">[{Array.from(entry.raw).join(', ')}]</td>
								<td class="mono raw">{hexString(entry.raw)}</td>
								<td>
									{#if entry.writable}
										<button
											class="edit-btn"
											onclick={() => startEdit(entry.sub, entry.raw!)}
										>
											<span class="material-symbols-outlined">edit</span>
										</button>
									{/if}
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		</Card>
	{/if}
</div>

{#if editSub !== null}
	<Dialog headline="Edit Drive Param 0x{editSub.toString(16).padStart(2, '0')}" onclose={() => (editSub = null)}>
		<div class="edit-dialog">
			<label>
				Values (comma-separated bytes):
				<input
					type="text"
					bind:value={editValue}
					class="edit-input"
				/>
			</label>
			<div class="edit-actions">
				<Button variant="text" onclick={() => (editSub = null)}>Cancel</Button>
				<Button variant="filled" onclick={writeParam} disabled={writing}>
					{writing ? 'Writing...' : 'Write'}
				</Button>
			</div>
		</div>
	</Dialog>
{/if}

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

	.edit-btn {
		background: none;
		border: none;
		cursor: pointer;
		color: var(--m3c-primary);
		padding: 4px;
		border-radius: 50%;
	}

	.edit-btn:hover {
		background: var(--m3c-surface-container-highest);
	}

	.edit-btn .material-symbols-outlined {
		font-size: 18px;
	}

	.edit-dialog {
		padding: 0 1.5rem 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.edit-dialog label {
		@apply --m3-label-large;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.edit-input {
		@apply --m3-body-large;
		font-family: 'JetBrains Mono', 'SF Mono', monospace;
		background: var(--m3c-surface-container-highest);
		color: var(--m3c-on-surface);
		border: 1px solid var(--m3c-outline);
		border-radius: 0.5rem;
		padding: 0.75rem 1rem;
		width: 100%;
		box-sizing: border-box;
	}

	.edit-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
