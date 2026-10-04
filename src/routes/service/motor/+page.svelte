<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { Button, Icon, Switch, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconPlay from '@ktibow/iconset-material-symbols/play-arrow';
	import iconStop from '@ktibow/iconset-material-symbols/stop';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage, hexString } from '#lib/dayton.js';
	import {
		CALIBRATION_STATUS,
		calibrationCommand,
		gearRatioFor,
		readCalibrationSupport,
		readGearRatio,
		readGearRatioEnabled,
		readMotorCounters,
		readMotorCrc,
		readMotorParamsVersion,
		readSpeed,
		readTorqueLive,
		writeGearRatio,
		writeGearRatioEnabled,
		writeMotorCrc,
		writeMotorParamsVersion,
		type Probe
	} from '#lib/service.js';

	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

	let calSupport = $state<Probe<boolean> | null>(null);
	let counters = $state<Probe<number[]> | null>(null);
	let gear = $state<Probe<{ low: number; high: number }> | null>(null);
	let gearEnabled = $state<Probe<boolean> | null>(null);
	let crc = $state<Probe<number[]> | null>(null);
	let paramsVersion = $state<Probe<number[]> | null>(null);

	async function load() {
		calSupport = await readCalibrationSupport(app.device);
		counters = await readMotorCounters(app.device);
		gear = await readGearRatio(app.device);
		gearEnabled = await readGearRatioEnabled(app.device);
		if (settings.expertMode) {
			crc = await readMotorCrc(app.device);
			paramsVersion = await readMotorParamsVersion(app.device);
		}
	}

	onMount(load);

	// ── Calibration ──
	type CalState = { phase: 'idle' | 'running' | 'done' | 'failed'; status: number | null; error: number | null; message?: string };
	let cal = $state<CalState>({ phase: 'idle', status: null, error: null });
	let calStop = false;

	async function startCalibration() {
		const ok = await confirmAction({
			title: 'Calibrate the motor?',
			message:
				'The motor will spin on its own. Put the bike on a stand with the rear wheel off the ground, keep hands, feet and clothing clear of the cranks and wheel, and don’t pedal until it finishes.',
			confirmText: 'Start',
			force: true
		});
		if (!ok) return;
		calStop = false;
		cal = { phase: 'running', status: null, error: null };
		app.log('cmd', 'Motor calibration: start');
		const start = await calibrationCommand(app.device, 1);
		if (!start.ok) {
			cal = { phase: 'failed', status: null, error: start.nak, message: start.error };
			app.log('error', `Calibration start failed: ${start.error}`);
			return;
		}
		while (!calStop) {
			await sleep(1000);
			const s = await calibrationCommand(app.device, 2);
			if (!s.ok) {
				cal = { phase: 'failed', status: null, error: s.nak, message: s.error };
				break;
			}
			cal = { ...cal, status: s.status, error: s.error };
			if (s.status === 2) {
				cal = { ...cal, phase: 'done' };
				app.log('success', 'Motor calibration completed');
				snackbar('Calibration complete');
				return;
			}
			if (s.status !== 1 || (s.error ?? 0) !== 0) {
				cal = { ...cal, phase: 'failed', message: `Motor reported error ${s.error ?? '?'}` };
				break;
			}
		}
		await calibrationCommand(app.device, 3);
		if (calStop) cal = { ...cal, phase: 'idle', message: 'Stopped' };
		app.log(cal.phase === 'failed' ? 'error' : 'info', `Motor calibration ended: ${cal.message ?? cal.phase}`);
	}

	function stopCalibration() {
		calStop = true;
	}

	// ── Live monitors ──
	let live = $state<'speed' | 'torque' | null>(null);
	let speedRaw = $state<number | null>(null);
	let torque = $state<{ angle: number; torque: number } | null>(null);
	let liveError = $state<string | null>(null);

	async function runLive(kind: 'speed' | 'torque') {
		if (live) return;
		live = kind;
		liveError = null;
		while (live === kind) {
			const r = kind === 'speed' ? await readSpeed(app.device) : await readTorqueLive(app.device);
			if (r.status !== 'ok') {
				liveError = r.status === 'unsupported' ? 'Not supported on this bike' : r.reason;
				live = null;
				break;
			}
			if (kind === 'speed') speedRaw = r.value as number;
			else torque = r.value as { angle: number; torque: number };
			await sleep(150);
		}
	}

	onDestroy(() => {
		live = null;
		calStop = true;
	});

	// ── Gear ratio ──
	let chainring = $state('');
	let cogLow = $state('');
	let cogHigh = $state('');
	const gearDraft = $derived.by(() => {
		const c = Number(chainring), lo = Number(cogLow), hi = Number(cogHigh);
		if (![c, lo, hi].every((n) => Number.isInteger(n) && n > 0 && n < 100)) return null;
		return { low: gearRatioFor(c, lo), high: gearRatioFor(c, hi) };
	});

	async function applyGear() {
		if (!gearDraft) return;
		const ok = await confirmAction({
			title: 'Write gear ratio?',
			message: `Sets the motor’s gear ratio to ${gearDraft.low} / ${gearDraft.high} (10 × chainring ÷ cog). Only needed after changing the chainring or cassette on bikes whose motor uses it. Turbo Studio normally only allows this with dealer permission.`,
			confirmText: 'Write',
			force: true
		});
		if (!ok) return;
		await app.task('Gear ratio', async () => {
			const res = await writeGearRatio(app.device, gearDraft.low, gearDraft.high);
			if (!res.ok) throw new Error(errorMessage(res.error));
			gear = await readGearRatio(app.device);
			app.log('success', `Gear ratio set to ${gearDraft.low}/${gearDraft.high}`);
			snackbar('Gear ratio written');
		});
	}

	async function toggleGearEnabled(on: boolean) {
		await app.task('Gear ratio enable', async () => {
			const res = await writeGearRatioEnabled(app.device, on);
			if (!res.ok) throw new Error(errorMessage(res.error));
			gearEnabled = await readGearRatioEnabled(app.device);
		});
	}

	// ── Expert: CRC & parameters version ──
	let crcDraft = $state('');
	let versionDraft = $state('');

	async function applyCrc() {
		const bytes = crcDraft.trim().split(/[\s,]+/).map((h) => parseInt(h, 16));
		if (bytes.length !== 4 || bytes.some((b) => !(b >= 0 && b <= 255))) {
			return snackbar('Enter 4 hex bytes, e.g. 49 33 e7 d0');
		}
		const ok = await confirmAction({
			title: 'Write motor CRC?',
			message: `Writes ${bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')} as the motor’s parameter checksum. Turbo Studio writes this after flashing motor parameters; a wrong value can make the motor reject its configuration. Note the current value first.`,
			confirmText: 'Write',
			force: true
		});
		if (!ok) return;
		await app.task('Motor CRC', async () => {
			const res = await writeMotorCrc(app.device, bytes);
			if (!res.ok) throw new Error(errorMessage(res.error));
			crc = await readMotorCrc(app.device);
		});
	}

	async function applyVersion() {
		const v = Number(versionDraft);
		if (!Number.isInteger(v) || v < 0 || v > 255) return snackbar('Enter a number from 0 to 255');
		const ok = await confirmAction({
			title: 'Write motor parameters version?',
			message: `Sets the motor parameters version byte to ${v}. Only Brose motors use this; it’s normally written alongside a parameter update.`,
			confirmText: 'Write',
			force: true
		});
		if (!ok) return;
		await app.task('Parameters version', async () => {
			const res = await writeMotorParamsVersion(app.device, v);
			if (!res.ok) throw new Error(errorMessage(res.error));
			paramsVersion = await readMotorParamsVersion(app.device);
		});
	}
</script>

<section class="panel">
	<div class="panel-head">
		<h2>Motor calibration</h2>
		{#if calSupport}
			<span class="badge" class:ok={calSupport.status === 'ok' && calSupport.value}>
				{calSupport.status === 'ok' ? (calSupport.value ? 'Supported' : 'Not supported') : 'Unknown'}
			</span>
		{/if}
	</div>
	<p>
		Re-teaches the motor its sensor offsets — useful after a motor or sensor replacement, or when
		assist feels uneven. The motor spins by itself while it runs.
	</p>
	<div class="callout warn">
		<Icon icon={iconWarning} size={20} />
		<p>Bike on a stand, rear wheel free, hands and feet clear of the cranks.</p>
	</div>

	{#if cal.phase !== 'idle' || cal.message}
		<div class="kv">
			<div><span class="k">Status</span><span class="v">{cal.phase === 'running' ? (cal.status != null ? CALIBRATION_STATUS[cal.status] ?? cal.status : 'Starting…') : cal.phase === 'done' ? 'Completed' : cal.phase === 'failed' ? 'Failed' : 'Stopped'}</span></div>
			{#if cal.error}<div><span class="k">Error code</span><span class="v">{cal.error}</span></div>{/if}
			{#if cal.message}<div><span class="k">Details</span><span class="v">{cal.message}</span></div>{/if}
		</div>
	{/if}

	<div class="panel-actions">
		{#if cal.phase === 'running'}
			<Button variant="filled" iconType="left" onclick={stopCalibration}>
				<Icon icon={iconStop} />
				Stop
			</Button>
		{:else}
			<Button
				variant="filled"
				iconType="left"
				onclick={startCalibration}
				disabled={app.busy || (calSupport?.status === 'ok' && !calSupport.value && !settings.expertMode)}
			>
				<Icon icon={iconPlay} />
				Start calibration
			</Button>
			{#if calSupport?.status === 'ok' && !calSupport.value}
				<span class="muted hint">
					{settings.expertMode ? 'The motor says it doesn’t support calibration — expert mode lets you try anyway.' : 'This motor reports that it doesn’t support calibration.'}
				</span>
			{/if}
		{/if}
	</div>
</section>

<section class="panel">
	<h2>Live test</h2>
	<p>
		Watch the motor’s sensors in real time — spin the rear wheel by hand (bike on a stand) to check
		the speed sensor, or press on a pedal to check the torque sensor.
	</p>
	<div class="live">
		<div class="gauge-card">
			<span class="k">Wheel speed (raw)</span>
			<span class="big">{speedRaw ?? '—'}</span>
			<span class="muted s">{speedRaw != null ? `≈ ${(speedRaw / 10).toFixed(1)} km/h if reported in 0.1 km/h` : 'Unit not documented'}</span>
			<Button variant={live === 'speed' ? 'filled' : 'tonal'} iconType="left" onclick={() => (live === 'speed' ? (live = null) : runLive('speed'))} disabled={live === 'torque'}>
				<Icon icon={live === 'speed' ? iconStop : iconPlay} />
				{live === 'speed' ? 'Stop' : 'Start'}
			</Button>
		</div>
		<div class="gauge-card">
			<span class="k">Torque sensor</span>
			<span class="big">{torque ? `${torque.torque.toFixed(1)}` : '—'}<small> Nm</small></span>
			<span class="muted s">{torque ? `Crank angle ${torque.angle.toFixed(1)}°` : 'Pedal force and crank angle'}</span>
			<Button variant={live === 'torque' ? 'filled' : 'tonal'} iconType="left" onclick={() => (live === 'torque' ? (live = null) : runLive('torque'))} disabled={live === 'speed'}>
				<Icon icon={live === 'torque' ? iconStop : iconPlay} />
				{live === 'torque' ? 'Stop' : 'Start'}
			</Button>
		</div>
	</div>
	{#if liveError}<p class="unsupported">{liveError}</p>{/if}
</section>

<section class="panel">
	<div class="panel-head">
		<h2>Counters</h2>
		<Button variant="text" iconType="left" onclick={load} disabled={app.busy}>
			<Icon icon={iconRefresh} />
			Refresh
		</Button>
	</div>
	{#if counters?.status === 'ok'}
		<p>Lifetime counters stored in the motor. Their exact meaning (distance, hours, starts…) isn’t documented yet, so they’re shown as-is.</p>
		<div class="kv">
			{#each counters.value as value, i (i)}
				<div><span class="k">Counter {i + 1}</span><span class="v">{value.toLocaleString()}</span></div>
			{/each}
		</div>
	{:else}
		<p class="unsupported">{counters ? 'Not available on this motor.' : 'Reading…'}</p>
	{/if}
</section>

<section class="panel">
	<div class="panel-head">
		<h2>Gear ratio</h2>
		{#if gearEnabled?.status === 'ok'}
			<span class="badge" class:accent={gearEnabled.value}>{gearEnabled.value ? 'Enabled' : 'Not enabled'}</span>
		{/if}
	</div>
	{#if gear?.status === 'ok'}
		<div class="kv">
			<div><span class="k">Low gear ratio</span><span class="v">{gear.value.low}</span></div>
			<div><span class="k">High gear ratio</span><span class="v">{gear.value.high}</span></div>
		</div>
		<p>
			Stored as 10 × chainring teeth ÷ cog teeth. Some motors use it to adapt assist to your gearing
			— update it after fitting a different chainring or cassette.
		</p>
		{#if settings.expertMode}
			<div class="gear-form">
				<TextFieldOutlined label="Chainring teeth" bind:value={chainring} inputmode="numeric" />
				<TextFieldOutlined label="Largest cog" bind:value={cogLow} inputmode="numeric" />
				<TextFieldOutlined label="Smallest cog" bind:value={cogHigh} inputmode="numeric" />
			</div>
			<div class="panel-actions center">
				<span class="muted">{gearDraft ? `New ratio ${gearDraft.low} / ${gearDraft.high}` : 'Enter your drivetrain'}</span>
				<span class="spacer"></span>
				{#if gearEnabled?.status === 'ok'}
					<label class="switch-label">
						<Switch checked={gearEnabled.value} disabled={app.busy} onchange={(e) => toggleGearEnabled(e.currentTarget.checked)} />
						Use gear ratio
					</label>
				{/if}
				<Button variant="filled" onclick={applyGear} disabled={!gearDraft || app.busy}>Write</Button>
			</div>
		{:else}
			<p class="muted hint">Turn on Expert mode in Settings to change it.</p>
		{/if}
	{:else}
		<p class="unsupported">{gear ? 'Not available on this motor.' : 'Reading…'}</p>
	{/if}
</section>

{#if settings.expertMode}
	<section class="panel expert">
		<div class="panel-head">
			<h2>Motor parameters</h2>
			<span class="badge warn">Expert</span>
		</div>
		<p>
			Bookkeeping values Turbo Studio writes after flashing motor parameters. You should only need
			these when restoring a motor’s configuration by hand.
		</p>
		<div class="kv">
			<div><span class="k">CRC</span><span class="v mono">{crc?.status === 'ok' ? hexString(new Uint8Array(crc.value)) : '—'}</span></div>
			<div><span class="k">Parameters version</span><span class="v mono">{paramsVersion?.status === 'ok' ? paramsVersion.value.join(', ') : '—'}</span></div>
		</div>
		<div class="gear-form">
			<TextFieldOutlined label="New CRC (4 hex bytes)" bind:value={crcDraft} />
			<Button variant="outlined" onclick={applyCrc} disabled={app.busy || !crcDraft.trim()}>Write CRC</Button>
		</div>
		<div class="gear-form">
			<TextFieldOutlined label="New parameters version (0–255)" bind:value={versionDraft} inputmode="numeric" />
			<Button variant="outlined" onclick={applyVersion} disabled={app.busy || !versionDraft.trim()}>Write version</Button>
		</div>
	</section>
{/if}

<style>
	.hint {
		@apply --m3-body-small;
		align-self: center;
	}

	.live {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0.75rem;
	}

	.gauge-card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.25rem;
		padding: 1.25rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);

		.k {
			@apply --m3-label-medium;
			color: var(--m3c-on-surface-variant);
		}

		.big {
			@apply --m3-display-small;
			color: var(--m3c-primary);
			font-variant-numeric: tabular-nums;
		}

		small {
			@apply --m3-title-medium;
			color: var(--m3c-on-surface-variant);
		}

		.s {
			@apply --m3-body-small;
			margin-bottom: 0.5rem;
		}
	}

	.gear-form {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		gap: 0.5rem;
		align-items: center;
	}

	.center {
		align-items: center;
	}

	.spacer {
		flex: 1;
	}

	.switch-label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		@apply --m3-body-medium;
		cursor: pointer;
	}

	.expert {
		outline: 1px solid color-mix(in oklab, var(--warn) 40%, transparent);
	}
</style>
