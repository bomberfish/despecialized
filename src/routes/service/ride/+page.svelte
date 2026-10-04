<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, ConnectedButtons, Icon, Slider, Switch, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconSave from '@ktibow/iconset-material-symbols/save-outline';
	import iconUndo from '@ktibow/iconset-material-symbols/restart-alt';
	import iconDownload from '@ktibow/iconset-material-symbols/download';
	import iconUpload from '@ktibow/iconset-material-symbols/upload';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage } from '#lib/dayton.js';
	import {
		DRIVE_MODES,
		LIMP_MODES,
		TUNE_PARAMS,
		download,
		readChinaBeeper,
		readDriveMode,
		readLimpMode,
		readSecondarySpeed,
		readTune,
		writeChinaBeeper,
		writeDriveMode,
		writeLimpMode,
		writeSecondarySpeed,
		writeTune,
		type Probe
	} from '#lib/service.js';

	let tune = $state<Record<number, Probe<number[]>> | null>(null);
	/** Edited values, keyed by tune sub-command. */
	let edits = $state<Record<number, number[]>>({});
	let driveMode = $state<Probe<number> | null>(null);
	let limp = $state<Probe<number> | null>(null);
	let beeper = $state<Probe<boolean> | null>(null);
	let secLimit = $state<Probe<number> | null>(null);
	let secDefault = $state<Probe<number> | null>(null);
	let loaded = $state(false);

	async function load() {
		await app.task('Ride settings read', async () => {
			tune = await readTune(app.device);
			edits = Object.fromEntries(
				Object.entries(tune).flatMap(([sub, p]) => (p.status === 'ok' ? [[sub, [...p.value]]] : []))
			);
			driveMode = await readDriveMode(app.device);
			limp = await readLimpMode(app.device);
			beeper = await readChinaBeeper(app.device);
			secLimit = await readSecondarySpeed(app.device, 'limit');
			secDefault = await readSecondarySpeed(app.device, 'default');
			if (secLimit.status === 'ok') secDraft.limit = String(secLimit.value);
			if (secDefault.status === 'ok') secDraft.default = String(secDefault.value);
			loaded = true;
			app.log('success', 'Ride settings read');
		}, { wait: true });
	}

	onMount(load);

	const original = (sub: number) => {
		const p = tune?.[sub];
		return p?.status === 'ok' ? p.value : null;
	};

	const changed = $derived(
		TUNE_PARAMS.filter((p) => {
			const o = original(p.sub);
			return o && edits[p.sub] && edits[p.sub].join() !== o.join();
		})
	);

	function discard() {
		for (const p of TUNE_PARAMS) {
			const o = original(p.sub);
			if (o) edits[p.sub] = [...o];
		}
	}

	async function save() {
		const list = changed.map((p) => `${p.label}: ${original(p.sub)!.join(', ')} → ${edits[p.sub].join(', ')}`);
		const ok = await confirmAction({
			title: `Write ${changed.length} ride setting${changed.length === 1 ? '' : 's'}?`,
			message: `${list.join('\n')}\n\nYou can put the old values back with Undo before saving again, or restore a backup.`,
			confirmText: 'Write'
		});
		if (!ok) return;
		await app.task('Ride settings write', async () => {
			const res = await writeTune(
				app.device,
				changed.map((p) => ({ sub: p.sub, bytes: edits[p.sub] }))
			);
			if (!res.ok) throw new Error(`${TUNE_PARAMS.find((p) => p.sub === res.sub)?.label}: ${res.error}`);
			app.log('success', `Wrote ${changed.length} ride settings`);
			snackbar('Ride settings saved');
			tune = await readTune(app.device);
		});
	}

	function backup() {
		const values = Object.fromEntries(
			TUNE_PARAMS.flatMap((p) => {
				const o = original(p.sub);
				return o ? [[p.key, o]] : [];
			})
		);
		const serial = app.bike?.bikeSerial || 'bike';
		download(
			`despecialized-${serial}-ride-settings.json`,
			JSON.stringify({ bike: serial, savedAt: new Date().toISOString(), tune: values }, null, 2),
			'application/json'
		);
	}

	async function restore(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		try {
			const json = JSON.parse(await file.text());
			let applied = 0;
			for (const p of TUNE_PARAMS) {
				const v = json?.tune?.[p.key];
				const o = original(p.sub);
				if (Array.isArray(v) && o && v.length === o.length && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
					edits[p.sub] = [...v];
					applied++;
				}
			}
			snackbar(applied ? `Loaded ${applied} settings — review and save` : 'No matching settings in that file');
		} catch {
			snackbar('That file isn’t a ride settings backup');
		}
	}

	async function setDriveMode(mode: number) {
		await app.task('Drive mode', async () => {
			const res = await writeDriveMode(app.device, mode);
			if (!res.ok) throw new Error(errorMessage(res.error));
			driveMode = await readDriveMode(app.device);
			app.log('success', `Drive mode set to ${DRIVE_MODES.find((m) => m.value === mode)?.label}`);
		});
	}

	async function setBeeper(on: boolean) {
		await app.task('Overspeed beeper', async () => {
			const res = await writeChinaBeeper(app.device, on);
			if (!res.ok) throw new Error(errorMessage(res.error));
			beeper = await readChinaBeeper(app.device);
			app.log('success', `Overspeed beeper ${on ? 'on' : 'off'}`);
		});
	}

	async function setLimp(mode: number) {
		const ok = await confirmAction({
			title: `Set limp mode to “${LIMP_MODES[mode]}”?`,
			message:
				'Limp mode limits motor power, for example after the system detects tampering or a fault. Changing it can hide a real problem — make sure you know why it was set.',
			confirmText: 'Set',
			force: true
		});
		if (!ok) return;
		await app.task('Limp mode', async () => {
			const res = await writeLimpMode(app.device, mode);
			if (!res.ok) throw new Error(errorMessage(res.error));
			limp = await readLimpMode(app.device);
			app.log('success', `Limp mode set to ${LIMP_MODES[mode]}`);
		});
	}

	let secDraft = $state<Record<'limit' | 'default', string>>({ limit: '', default: '' });

	async function setSecondary(which: 'limit' | 'default') {
		const v = Number(secDraft[which].trim());
		if (!Number.isInteger(v) || v < 0 || v > 255) return snackbar('Enter a whole number from 0 to 255');
		const ok = await confirmAction({
			title: `Set secondary max speed ${which} to ${v}?`,
			message: 'This is a motor-side speed cap. Raising it beyond your local legal limit may make the bike illegal on public roads.',
			confirmText: 'Write'
		});
		if (!ok) return;
		await app.task('Secondary speed', async () => {
			const res = await writeSecondarySpeed(app.device, which, v);
			if (!res.ok) throw new Error(errorMessage(res.error));
			if (which === 'limit') secLimit = await readSecondarySpeed(app.device, 'limit');
			else secDefault = await readSecondarySpeed(app.device, 'default');
		});
	}

	const maxFor = (values: number[]) => (values.every((v) => v <= 100) ? 100 : 255);
</script>

<section class="panel">
	<div class="panel-head">
		<h2>Drive mode</h2>
		<Button variant="text" iconType="left" onclick={load} disabled={app.busy}>
			<Icon icon={iconRefresh} />
			Refresh
		</Button>
	</div>
	{#if !driveMode}
		<p class="unsupported">Reading…</p>
	{:else if driveMode.status !== 'ok'}
		<p class="unsupported">This bike doesn’t report its drive mode.</p>
	{:else}
		<p>Switches the active assist mode right now, like pressing the remote.</p>
		<ConnectedButtons>
			{#each DRIVE_MODES as mode (mode.value)}
				<Button variant="filled" label>
					<input
						type="radio"
						name="drive-mode"
						checked={driveMode.value === mode.value}
						disabled={app.busy}
						onchange={() => setDriveMode(mode.value)}
					/>
					{mode.label}
				</Button>
			{/each}
		</ConnectedButtons>
	{/if}
</section>

<section class="panel">
	<div class="panel-head">
		<h2>Tune</h2>
		<div class="panel-actions">
			<Button variant="text" iconType="left" onclick={backup} disabled={!loaded}>
				<Icon icon={iconDownload} />
				Backup
			</Button>
			<Button variant="text" iconType="left" label>
				<input type="file" accept="application/json,.json" onchange={restore} disabled={!loaded} />
				<Icon icon={iconUpload} />
				Restore
			</Button>
		</div>
	</div>
	<p>
		The same settings Specialized’s app and Turbo Studio adjust. Save a backup before you change
		anything.
	</p>

	{#if !tune}
		<p class="unsupported">Reading…</p>
	{:else}
		<div class="params">
			{#each TUNE_PARAMS as param (param.sub)}
				{@const p = tune[param.sub]}
				<div class="param" class:dirty={changed.includes(param)}>
					<div class="param-head">
						<div>
							<strong>{param.label}</strong>
							<span class="muted">{param.description}</span>
						</div>
						{#if p.status === 'ok' && param.kind === 'toggle'}
							<label class="switch">
								<Switch
									checked={edits[param.sub]?.[0] !== 0}
									onchange={(e) => (edits[param.sub] = [e.currentTarget.checked ? 1 : 0])}
								/>
							</label>
						{/if}
					</div>

					{#if p.status !== 'ok'}
						<span class="unsupported">Not supported on this bike</span>
					{:else if param.kind !== 'toggle'}
						<div class="levels">
							{#each edits[param.sub] as _, i (i)}
								<div class="level">
									<span class="level-label">
										{param.kind === 'pair' ? (i === 0 ? 'Value A' : 'Value B') : `Level ${i + 1}`}
										<span class="level-value">{edits[param.sub][i]}</span>
									</span>
									<Slider
										bind:value={edits[param.sub][i]}
										min={0}
										max={maxFor(original(param.sub) ?? [])}
										step={1}
										size="xs"
									/>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{/each}
		</div>

		<div class="callout warn">
			<Icon icon={iconWarning} size={20} />
			<p>
				Value positions aren’t fully documented. On the test bike, support read 35 / 75 / 100 / 50 —
				which looks like per-mode percentages (Eco, Sport, Turbo, …). Change one value at a time
				and test ride.
			</p>
		</div>

		<div class="panel-actions save-row">
			<span class="muted">{changed.length ? `${changed.length} unsaved change${changed.length === 1 ? '' : 's'}` : 'No changes'}</span>
			<Button variant="text" iconType="left" onclick={discard} disabled={!changed.length}>
				<Icon icon={iconUndo} />
				Undo
			</Button>
			<Button variant="filled" iconType="left" onclick={save} disabled={!changed.length || app.busy}>
				<Icon icon={iconSave} />
				Save to bike
			</Button>
		</div>
	{/if}
</section>

<section class="panel">
	<h2>Speed & feedback</h2>
	<div class="rows">
		<div class="row">
			<div>
				<strong>Overspeed beeper</strong>
				<span class="muted">China-market setting: beeps when you exceed the assist limit.</span>
			</div>
			{#if beeper?.status === 'ok'}
				<label class="switch">
					<Switch checked={beeper.value} disabled={app.busy} onchange={(e) => setBeeper(e.currentTarget.checked)} />
				</label>
			{:else}
				<span class="unsupported">{beeper ? 'Not supported' : '…'}</span>
			{/if}
		</div>
		{#each [{ key: 'limit', label: 'Secondary max speed', probe: secLimit }, { key: 'default', label: 'Secondary max speed default', probe: secDefault }] as row (row.key)}
			<div class="row">
				<div>
					<strong>{row.label}</strong>
					<span class="muted">A second, motor-side speed cap used on some models (units unverified).</span>
				</div>
				{#if row.probe?.status === 'ok'}
					{@const key = row.key as 'limit' | 'default'}
					<div class="inline-edit">
						<TextFieldOutlined label="Raw value" bind:value={secDraft[key]} inputmode="numeric" />
						<Button
							variant="tonal"
							onclick={() => setSecondary(key)}
							disabled={app.busy || secDraft[key] === String(row.probe.value)}
						>
							Write
						</Button>
					</div>
				{:else}
					<span class="unsupported">{row.probe ? 'Not supported' : '…'}</span>
				{/if}
			</div>
		{/each}
		<div class="row">
			<div>
				<strong>Limp mode</strong>
				<span class="muted">Reduced-power state the motor enters after detecting a fault or tampering.</span>
			</div>
			{#if limp?.status === 'ok'}
				<span class="badge" class:warn={limp.value > 1}>{LIMP_MODES[limp.value] ?? `0x${limp.value.toString(16)}`}</span>
			{:else}
				<span class="unsupported">{limp ? 'Not supported' : '…'}</span>
			{/if}
		</div>
		{#if settings.expertMode && limp?.status === 'ok'}
			<div class="expert">
				<span class="badge warn">Expert</span>
				<div class="panel-actions">
					{#each [1, 2, 3] as mode (mode)}
						<Button variant="outlined" onclick={() => setLimp(mode)} disabled={app.busy || limp.value === mode}>
							{LIMP_MODES[mode]}
						</Button>
					{/each}
				</div>
			</div>
		{/if}
	</div>
</section>

<style>
	.params {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.param {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1rem 1.25rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);
		outline: 2px solid transparent;
		transition: outline-color var(--m3-easing-fast);

		&.dirty {
			outline-color: color-mix(in oklab, var(--m3c-primary) 60%, transparent);
		}
	}

	.param-head,
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;

		> div {
			display: flex;
			flex-direction: column;
			gap: 0.125rem;
			@apply --m3-body-small;
		}

		strong {
			@apply --m3-title-small;
		}
	}

	.levels {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
		gap: 0.5rem 1.25rem;
	}

	.level {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.level-label {
		display: flex;
		justify-content: space-between;
		@apply --m3-label-medium;
		color: var(--m3c-on-surface-variant);
	}

	.level-value {
		color: var(--m3c-primary);
		font-variant-numeric: tabular-nums;
	}

	.switch {
		display: flex;
		cursor: pointer;
	}

	.save-row {
		align-items: center;
		justify-content: flex-end;

		.muted {
			@apply --m3-body-medium;
			margin-right: auto;
		}
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.row {
		padding: 0.875rem 1.25rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);
	}

	.inline-edit {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		max-width: 14rem;
	}

	.expert {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
		padding: 0 0.5rem;
	}
</style>
