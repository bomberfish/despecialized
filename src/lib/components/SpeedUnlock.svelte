<script lang="ts">
	import { app } from '#lib/state.svelte';
	import { ORIGINAL_CIRCUMFERENCE, SPEED_CLASSES } from '#lib/dayton';
	import { Button, Card, Slider } from 'm3-svelte';

	let targetKmh = $state(45);
	let motorLimitKmh = $state(33);
	let currentCirc = $state(ORIGINAL_CIRCUMFERENCE);
	let busy = $state(false);
	let loaded = $state(false);

	let calculatedCirc = $derived(Math.round(ORIGINAL_CIRCUMFERENCE * (motorLimitKmh / targetKmh)));
	let speedoRatio = $derived(calculatedCirc / ORIGINAL_CIRCUMFERENCE);
	let effectiveMph = $derived(targetKmh / 1.60934);

	async function loadCurrent() {
		if (!app.device.connected) return;
		busy = true;

		const circ = await app.device.readCircumference();
		if (circ !== null) currentCirc = circ;

		const limit = await app.device.readMotorSpeedLimit();
		if (limit !== null) motorLimitKmh = limit;

		loaded = true;
		busy = false;
		app.log('info', `Current circumference: ${currentCirc}mm, motor limit: ${motorLimitKmh} km/h`);
	}

	async function applyCircumference() {
		if (!app.device.connected) return;
		busy = true;
		app.log('cmd', `Writing circumference: ${calculatedCirc}mm (target: ${targetKmh} km/h)`);

		const result = await app.device.writeCircumference(calculatedCirc);
		if (result.ok) {
			app.log('success', `Circumference set to ${calculatedCirc}mm`);
			currentCirc = calculatedCirc;
		} else {
			const msg = typeof result.error === 'string' ? result.error : result.error.message;
			app.log('error', `Write failed: ${msg}`);
		}
		busy = false;
	}

	async function restoreCircumference() {
		if (!app.device.connected) return;
		busy = true;
		app.log('cmd', `Restoring circumference to ${ORIGINAL_CIRCUMFERENCE}mm`);

		const result = await app.device.writeCircumference(ORIGINAL_CIRCUMFERENCE);
		if (result.ok) {
			app.log('success', `Circumference restored to ${ORIGINAL_CIRCUMFERENCE}mm`);
			currentCirc = ORIGINAL_CIRCUMFERENCE;
		} else {
			const msg = typeof result.error === 'string' ? result.error : result.error.message;
			app.log('error', `Restore failed: ${msg}`);
		}
		busy = false;
	}

	async function applyFullUnlock() {
		if (!app.device.connected) return;
		busy = true;

		app.log('cmd', 'Applying full speed unlock...');

		app.log('cmd', 'Step 1/3: Writing HMI speed class → 28mph');
		const hmiResult = await app.device.writeSpeedClass('28mph');
		if (!hmiResult.ok) {
			const msg =
				typeof hmiResult.error === 'string' ? hmiResult.error : hmiResult.error.message;
			app.log('error', `HMI write failed: ${msg}`);
			busy = false;
			return;
		}
		app.log('success', 'HMI speed class set to 28mph');

		app.log('cmd', 'Step 2/3: Writing drive param 0x10 → [28,28,125,5,5,50,28]');
		const driveResult = await app.device.writeDriveParam(
			0x10,
			new Uint8Array([28, 28, 125, 5, 5, 50, 28])
		);
		if (!driveResult.ok) {
			const msg =
				typeof driveResult.error === 'string' ? driveResult.error : driveResult.error.message;
			app.log('error', `Drive param write failed: ${msg}`);
			busy = false;
			return;
		}
		app.log('success', 'Drive param 0x10 updated');

		app.log('cmd', `Step 3/3: Writing circumference → ${calculatedCirc}mm`);
		const circResult = await app.device.writeCircumference(calculatedCirc);
		if (!circResult.ok) {
			const msg =
				typeof circResult.error === 'string' ? circResult.error : circResult.error.message;
			app.log('error', `Circumference write failed: ${msg}`);
			busy = false;
			return;
		}
		currentCirc = calculatedCirc;
		app.log(
			'success',
			`Full unlock complete — effective cutoff: ${targetKmh} km/h (${effectiveMph.toFixed(1)} mph)`
		);
		busy = false;

		await app.readAll();
	}

	async function restoreAll() {
		if (!app.device.connected) return;
		busy = true;

		app.log('cmd', 'Restoring all values to stock...');

		app.log('cmd', 'Restoring HMI speed class → 20mph');
		await app.device.writeSpeedClass('20mph');

		app.log('cmd', 'Restoring drive param 0x10 → [20,20,125,5,5,50,20]');
		await app.device.writeDriveParam(0x10, new Uint8Array([20, 20, 125, 5, 5, 50, 20]));

		app.log('cmd', `Restoring circumference → ${ORIGINAL_CIRCUMFERENCE}mm`);
		await app.device.writeCircumference(ORIGINAL_CIRCUMFERENCE);
		currentCirc = ORIGINAL_CIRCUMFERENCE;

		app.log('success', 'All values restored to stock');
		busy = false;

		await app.readAll();
	}
</script>

<div class="page">
	<h1 class="page-title">Speed Unlock</h1>

	{#if !app.connected}
		<Card variant="outlined">
			<div class="empty">Connect a device first.</div>
		</Card>
	{:else}
		{#if !loaded}
			<div class="load-row">
				<Button variant="tonal" onclick={loadCurrent}>
					<span class="material-symbols-outlined">download</span>
					Load Current Values
				</Button>
			</div>
		{/if}

		<Card variant="filled">
			<div class="section">
				<h2>Circumference Calculator</h2>
				<p class="desc">
					The motor calculates speed from hall sensor pulses &times; wheel circumference.
					A smaller circumference makes it underestimate your actual speed, raising the
					assist cutoff. Same principle as SpeedBox / Badass Box dongles.
				</p>

				<div class="calc-grid">
					<div class="calc-field">
						<span class="calc-label">Motor Firmware Limit</span>
						<span class="calc-value">{motorLimitKmh.toFixed(1)} km/h</span>
						<span class="calc-note">read-only</span>
					</div>
					<div class="calc-field">
						<span class="calc-label">Current Circumference</span>
						<span class="calc-value" class:modified={currentCirc !== ORIGINAL_CIRCUMFERENCE}>
							{currentCirc}mm
						</span>
						<span class="calc-note">
							{currentCirc === ORIGINAL_CIRCUMFERENCE ? 'stock' : `original: ${ORIGINAL_CIRCUMFERENCE}mm`}
						</span>
					</div>
				</div>

				<div class="slider-section">
					<label class="slider-label">
						Target Assist Cutoff:
						<strong>{targetKmh} km/h ({effectiveMph.toFixed(1)} mph)</strong>
					</label>
					<input
						type="range"
						min="25"
						max="60"
						step="1"
						bind:value={targetKmh}
						class="speed-slider"
					/>
					<div class="slider-ticks">
						<span>25</span>
						<span>35</span>
						<span>45</span>
						<span>55</span>
						<span>60</span>
					</div>
				</div>

				<div class="result-grid">
					<Card variant="outlined">
						<div class="result-card">
							<span class="result-label">New Circumference</span>
							<span class="result-value">{calculatedCirc}mm</span>
							<span class="result-formula">
								{ORIGINAL_CIRCUMFERENCE} &times; ({motorLimitKmh.toFixed(1)} &divide; {targetKmh}) = {calculatedCirc}
							</span>
						</div>
					</Card>
					<Card variant="outlined">
						<div class="result-card">
							<span class="result-label">Speedometer Accuracy</span>
							<span class="result-value warn">{(speedoRatio * 100).toFixed(0)}%</span>
							<span class="result-formula">
								Display will read {(speedoRatio * 100).toFixed(0)}% of actual speed
							</span>
						</div>
					</Card>
				</div>

				<div class="action-row">
					<Button variant="filled" onclick={applyCircumference} disabled={busy}>
						Write Circumference Only
					</Button>
					<Button variant="outlined" onclick={restoreCircumference} disabled={busy}>
						Restore Stock Circumference
					</Button>
				</div>
			</div>
		</Card>

		<Card variant="filled">
			<div class="section">
				<h2>Full Unlock</h2>
				<p class="desc">
					Applies all three changes at once: HMI speed class (→ 28mph), drive parameter 0x10
					(speed values → 28), and wheel circumference (→ {calculatedCirc}mm for
					{targetKmh} km/h cutoff).
				</p>

				<div class="action-row">
					<Button variant="filled" onclick={applyFullUnlock} disabled={busy}>
						<span class="material-symbols-outlined">lock_open</span>
						Apply Full Unlock
					</Button>
					<Button variant="outlined" onclick={restoreAll} disabled={busy}>
						<span class="material-symbols-outlined">restore</span>
						Restore All to Stock
					</Button>
				</div>
			</div>
		</Card>

		<Card variant="outlined">
			<div class="section warn-section">
				<h3>
					<span class="material-symbols-outlined">warning</span>
					Important Notes
				</h3>
				<ul>
					<li>The speedometer and odometer will read low after the circumference mod.</li>
					<li>Use GPS or a cycling computer for accurate speed readings.</li>
					<li>The Specialized app or Turbo Studio may overwrite these values on firmware update.</li>
					<li>Exceeding the legal e-bike speed limit in your jurisdiction may void insurance or violate traffic law.</li>
					<li>Higher assist speeds increase motor/battery load and may reduce range.</li>
				</ul>
			</div>
		</Card>
	{/if}
</div>

<style>
	.page {
		max-width: 800px;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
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

	.load-row {
		display: flex;
		gap: 0.75rem;
	}

	.section {
		padding: 1.5rem;
	}

	.section h2 {
		@apply --m3-title-large;
		margin: 0 0 0.5rem;
		color: var(--m3c-on-surface);
	}

	.section h3 {
		@apply --m3-title-medium;
		margin: 0 0 0.75rem;
		color: var(--m3c-on-surface);
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.desc {
		@apply --m3-body-medium;
		color: var(--m3c-on-surface-variant);
		margin: 0 0 1.25rem;
		line-height: 1.5;
	}

	.calc-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.calc-field {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.calc-label {
		@apply --m3-label-medium;
		color: var(--m3c-on-surface-variant);
	}

	.calc-value {
		@apply --m3-title-large;
		color: var(--m3c-on-surface);
	}

	.calc-value.modified {
		color: var(--m3c-tertiary);
	}

	.calc-note {
		@apply --m3-label-small;
		color: var(--m3c-on-surface-variant);
	}

	.slider-section {
		margin-bottom: 1.5rem;
	}

	.slider-label {
		@apply --m3-label-large;
		display: block;
		margin-bottom: 0.75rem;
		color: var(--m3c-on-surface);
	}

	.slider-label strong {
		color: var(--m3c-primary);
	}

	.speed-slider {
		width: 100%;
		accent-color: var(--m3c-primary);
		height: 4px;
	}

	.slider-ticks {
		display: flex;
		justify-content: space-between;
		@apply --m3-label-small;
		color: var(--m3c-on-surface-variant);
		margin-top: 0.25rem;
	}

	.result-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.result-card {
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.result-label {
		@apply --m3-label-medium;
		color: var(--m3c-on-surface-variant);
	}

	.result-value {
		@apply --m3-headline-small;
		color: var(--m3c-primary);
	}

	.result-value.warn {
		color: var(--m3c-tertiary);
	}

	.result-formula {
		@apply --m3-label-small;
		color: var(--m3c-on-surface-variant);
		font-family: 'JetBrains Mono', 'SF Mono', monospace;
	}

	.action-row {
		display: flex;
		gap: 0.75rem;
		flex-wrap: wrap;
	}

	.warn-section {
		color: var(--m3c-on-surface-variant);
	}

	.warn-section .material-symbols-outlined {
		color: var(--m3c-error);
	}

	.warn-section ul {
		@apply --m3-body-small;
		margin: 0;
		padding-left: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	@media (max-width: 600px) {
		.calc-grid,
		.result-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
