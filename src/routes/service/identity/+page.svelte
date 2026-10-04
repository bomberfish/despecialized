<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Icon, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconSave from '@ktibow/iconset-material-symbols/save-outline';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage } from '#lib/dayton.js';
	import {
		HMI_IDENTITY_FIELDS,
		readHmiIdentity,
		writeHmiField,
		type HmiIdentity
	} from '#lib/service.js';

	let identity = $state<HmiIdentity | null>(null);
	let draft = $state<HmiIdentity>({ model: '', serial: '', year: '' });
	let loaded = $state(false);

	async function load() {
		identity = await readHmiIdentity(app.device);
		draft = { ...identity };
		loaded = true;
	}

	onMount(load);

	const changed = $derived(
		loaded && identity != null &&
		(draft.model !== identity.model || draft.serial !== identity.serial || draft.year !== identity.year)
	);

	const changedFields = $derived(
		HMI_IDENTITY_FIELDS.filter((f) => loaded && identity != null && draft[f.key] !== identity[f.key])
	);

	async function save() {
		if (!changedFields.length) return;
		const names = changedFields.map((f) => f.label).join(', ');
		const ok = await confirmAction({
			title: `Rewrite ${changedFields.length === 1 ? changedFields[0].label : 'identity fields'}?`,
			message: `This erases and rewrites ${names} on the display. The erase-before-write protocol uses the same magic constant Turbo Studio does — it's safe, but you should note the current values in case you want to restore them.`,
			confirmText: 'Write',
			force: true
		});
		if (!ok) return;
		await app.task('HMI identity', async () => {
			for (const f of changedFields) {
				const value = draft[f.key];
				const padded = new Uint8Array(f.maxLen);
				new TextEncoder().encodeInto(value, padded);
				const res = await writeHmiField(app.device, f.type, Array.from(padded));
				if (!res.ok) throw new Error(`${f.label}: ${errorMessage(res.error)}`);
				app.log('success', `${f.label} set to "${value}"`);
			}
			snackbar(changedFields.length === 1 ? `${changedFields[0].label} updated` : 'Identity updated');
			await load();
		});
	}

	function reset() {
		if (identity) draft = { ...identity };
	}
</script>

<section class="panel">
	<div class="panel-head">
		<h2>Current identity</h2>
		<Button variant="text" iconType="left" onclick={load} disabled={app.busy}>
			<Icon icon={iconRefresh} />
			Refresh
		</Button>
	</div>
	<p>
		These fields are stored on the HMI (head unit) and identify the bike. They're the same
		values Turbo Studio reads and writes during provisioning.
	</p>

	{#if !loaded}
		<p class="unsupported">Reading…</p>
	{:else if identity}
		<div class="kv">
			<div>
				<span class="k">HMI model</span>
				<span class="v">{identity.model || '(empty)'}</span>
			</div>
			<div>
				<span class="k">Bike serial</span>
				<span class="v">{identity.serial || '(empty)'}</span>
			</div>
			<div>
				<span class="k">Model year</span>
				<span class="v">{identity.year || '(empty)'}</span>
			</div>
		</div>
	{/if}
</section>

<section class="panel expert">
	<div class="panel-head">
		<h2>Edit identity</h2>
		<span class="badge warn">Expert</span>
	</div>
	<div class="callout warn">
		<Icon icon={iconWarning} size={20} />
		<p>
			Changing these fields modifies how the bike identifies itself. Note the current values
			before editing — there's no undo. Each field is erased then rewritten using the same
			protocol Turbo Studio uses (cmd 0x08 with magic 0xE41FAE6B).
		</p>
	</div>

	{#if loaded && identity}
		<div class="form">
			<TextFieldOutlined label="HMI model" bind:value={draft.model} maxlength={50} />
			<TextFieldOutlined label="Bike serial" bind:value={draft.serial} maxlength={16} />
			<TextFieldOutlined label="Model year" bind:value={draft.year} maxlength={4} inputmode="numeric" />
		</div>
		<div class="panel-actions">
			<Button variant="text" onclick={reset} disabled={app.busy || !changed}>
				Reset
			</Button>
			<span class="spacer"></span>
			<Button variant="filled" iconType="left" onclick={save} disabled={app.busy || !changed}>
				<Icon icon={iconSave} />
				Save {changedFields.length > 1 ? `(${changedFields.length} fields)` : ''}
			</Button>
		</div>
		{#if settings.showRaw}
			<p class="mono muted small">Info types: model=0x03, serial=0x02, year=0x04 · Erase magic: 0x6B 0xAE 0x1F 0xE4</p>
		{/if}
	{:else}
		<p class="unsupported">Connect a device first.</p>
	{/if}
</section>

<style>
	.form {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0.75rem;
		align-items: center;
	}

	.spacer {
		flex: 1;
	}

	.small {
		@apply --m3-body-small;
		margin: 0;
	}

	.expert {
		outline: 1px solid color-mix(in oklab, var(--warn) 40%, transparent);
	}
</style>
