<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Icon, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage, hexString } from '#lib/dayton.js';
	import {
		LOCK_NAMES,
		LOCK_STATES,
		readLockStatus,
		writeLockStatus,
		type Probe
	} from '#lib/service.js';

	let locks = $state<[Probe<number> | null, Probe<number> | null]>([null, null]);
	let writeDraft = $state<[string, string]>(['', '']);

	async function load() {
		locks = [await readLockStatus(app.device, 0), await readLockStatus(app.device, 1)];
	}

	onMount(load);

	function stateLabel(raw: number): string {
		return LOCK_STATES[raw] ?? `Unknown (${raw})`;
	}

	function stateTone(raw: number): string {
		if (raw === 1) return 'warn';
		if (raw === 2) return 'ok';
		if (raw === 18) return 'warn';
		return '';
	}

	async function writeLock(index: 0 | 1) {
		const v = Number(writeDraft[index]);
		if (!Number.isInteger(v) || v < 0 || v > 255) return snackbar('Enter a state value (0–255)');
		const ok = await confirmAction({
			title: `Set ${LOCK_NAMES[index]} state?`,
			message: `This writes state ${v} (${stateLabel(v)}) to the ${LOCK_NAMES[index].toLowerCase()}. Lock writes may require a prior key exchange that this tool can't perform — if the display NAKs with "Authentication failed", the lock hardware hasn't been paired.`,
			confirmText: 'Write',
			force: true
		});
		if (!ok) return;
		await app.task(LOCK_NAMES[index], async () => {
			const res = await writeLockStatus(app.device, index, v);
			if (!res.ok) throw new Error(errorMessage(res.error));
			locks[index] = await readLockStatus(app.device, index);
			app.log('success', `${LOCK_NAMES[index]} set to ${v} (${stateLabel(v)})`);
			snackbar(`${LOCK_NAMES[index]} updated`);
		});
	}
</script>

<section class="panel">
	<div class="panel-head">
		<h2>Lock status</h2>
		<Button variant="text" iconType="left" onclick={load} disabled={app.busy}>
			<Icon icon={iconRefresh} />
			Refresh
		</Button>
	</div>
	<p>
		Specialized bikes can have a frame lock and a battery lock controlled through the display.
		This reads their current state from the HMI.
	</p>

	<div class="kv">
		{#each [0, 1] as i (i)}
			{@const lock = locks[i]}
			<div>
				<span class="k">{LOCK_NAMES[i]}</span>
				{#if !lock}
					<span class="v">Reading…</span>
				{:else if lock.status === 'ok'}
					<span class="v">
						<span class="badge {stateTone(lock.value)}">{stateLabel(lock.value)}</span>
					</span>
					{#if settings.showRaw}
						<span class="raw mono">Raw: {lock.value} (0x{lock.value.toString(16).padStart(2, '0')})</span>
					{/if}
				{:else}
					<span class="v unsupported">{lock.status === 'unsupported' ? 'Not present' : lock.reason}</span>
				{/if}
			</div>
		{/each}
	</div>
</section>

<section class="panel expert">
	<div class="panel-head">
		<h2>Write lock state</h2>
		<span class="badge warn">Expert</span>
	</div>
	<div class="callout warn">
		<Icon icon={iconWarning} size={20} />
		<p>
			Lock writes require a key exchange between the display and the lock hardware. Without a
			prior pairing (normally done by Specialized's servers during activation), the display will
			reject the command. Reading the status works without pairing.
		</p>
	</div>

	<div class="lock-form">
		{#each [0, 1] as i (i)}
			{@const lock = locks[i]}
			{#if lock?.status === 'ok'}
				<div class="lock-row">
					<TextFieldOutlined label="{LOCK_NAMES[i]} state" bind:value={writeDraft[i]} inputmode="numeric" />
					<Button variant="outlined" onclick={() => writeLock(i as 0 | 1)} disabled={app.busy || !writeDraft[i].trim()}>
						Write
					</Button>
				</div>
			{/if}
		{/each}
	</div>

	<p class="muted hint">Known states: 0 = Unknown, 1 = Locked, 2 = Unlocked, 18 = Needs inspection.</p>
</section>

<style>
	.lock-form {
		display: grid;
		gap: 0.75rem;
	}

	.lock-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.raw {
		@apply --m3-body-small;
		color: var(--m3c-on-surface-variant);
	}

	.hint {
		@apply --m3-body-small;
	}

	.expert {
		outline: 1px solid color-mix(in oklab, var(--warn) 40%, transparent);
	}
</style>
