<script lang="ts">
	import { Button, ConnectedButtons, Icon, Slider, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconLockOpen from '@ktibow/iconset-material-symbols/lock-open-outline';
	import iconRestore from '@ktibow/iconset-material-symbols/restart-alt';
	import iconTire from '@ktibow/iconset-material-symbols/tire-repair-outline';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import iconSpeedo from '@ktibow/iconset-material-symbols/speed-outline';
	import { app } from '#lib/state.svelte.js';
	import { errorMessage, type CommandResult } from '#lib/dayton.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { CIRC_MAX, CIRC_MIN, isValidCirc } from '#lib/original.svelte.js';
	import NotConnected from './NotConnected.svelte';
	import UnlockDisclaimer from './UnlockDisclaimer.svelte';
	import OriginalCircumference from './OriginalCircumference.svelte';
	import { settings } from '#lib/settings.svelte.js';
	import { speed, speedAlt, speedValue, unitLabel } from '#lib/format.js';

	const MIN_KMH = 25;
	const MAX_KMH = 60;

	let mode = $state<'speed' | 'mm'>('speed');
	let targetKmh = $state(45);
	let exactMm = $state('');
	let busy = $state(false);

	const motorLimitKmh = $derived(app.bike?.motorSpeedLimitKmh || 32);
	const original = $derived(app.originalCirc);
	const currentCirc = $derived(app.bike?.wheelCircumference || original);
	const originalNoted = $derived(!!app.original?.confirmed);

	// Same formula as tools/usb/usb_speed_tool.py: original × (motor limit ÷ target).
	const newCirc = $derived(
		mode === 'speed'
			? Math.round(original * (motorLimitKmh / targetKmh))
			: Number(exactMm.trim())
	);
	const newCircValid = $derived(isValidCirc(newCirc));
	const newCutoffKmh = $derived(newCircValid ? motorLimitKmh * (original / newCirc) : 0);
	/** How much of the real speed the display will show. */
	const displayRatio = $derived(newCircValid ? newCirc / original : 1);
	const pct = (r: number) => `${Math.round(r * 100)}%`;

	// A few real speeds and what the display will claim at each.
	const examples = $derived(
		[15, 25, Math.round(newCutoffKmh)]
			.filter((v, i, a) => v > 0 && a.indexOf(v) === i)
			.map((real) => ({ real, shown: real * displayRatio }))
	);

	// Load what's on the bike the first time this page is visited.
	let requested = false;
	$effect(() => {
		if (app.connected && !app.bike && !app.busy && !requested) {
			requested = true;
			app.readAll();
		}
	});

	$effect(() => {
		if (mode === 'mm' && exactMm === '') exactMm = String(currentCirc);
	});

	const LEGAL_NOTE =
		'Assist above your local e-bike limit may make the bike illegal on public roads and void your warranty and insurance. You are responsible for where you ride.';

	const speedoNote = () =>
		`Your display, odometer, the Specialized app and ride recordings from the bike will show about ${pct(displayRatio)} of your real speed and distance. At ${speed(newCutoffKmh, 0)} real speed the display will read ${speed(motorLimitKmh, 0)}.`;

	const originalReminder = () =>
		`Your original circumference is ${original} mm — keep it written down. It’s what you’ll need to restore stock.`;

	/** Run a sequence of writes, stopping at the first failure. */
	async function run(steps: { label: string; write: () => Promise<CommandResult> }[]) {
		busy = true;
		app.busy = true;
		try {
			for (const [i, step] of steps.entries()) {
				app.log('cmd', `Step ${i + 1}/${steps.length}: ${step.label}`);
				const result = await step.write();
				if (!result.ok) {
					const msg = errorMessage(result.error);
					app.log('error', `${step.label} failed: ${msg}`);
					snackbar(`Write failed: ${msg}`);
					return false;
				}
				app.log('success', `${step.label} — done`);
			}
			return true;
		} finally {
			busy = false;
			app.busy = false;
		}
	}

	function precheck() {
		if (!newCircValid) {
			snackbar(`Circumference must be between ${CIRC_MIN} and ${CIRC_MAX} mm`);
			return false;
		}
		return true;
	}

	async function applyCircumference() {
		if (!precheck()) return;
		if (newCirc === currentCirc) {
			snackbar(`Already set to ${newCirc} mm`);
			return;
		}
		const ok = await confirmAction({
			title: 'Write wheel circumference?',
			message: `Changes the stored wheel circumference from ${currentCirc} mm to ${newCirc} mm, moving the real assist cutoff to about ${speed(newCutoffKmh, 0)}.\n\n${speedoNote()}\n\n${originalReminder()}\n\n${LEGAL_NOTE}`,
			force: true
		});
		if (!ok) return;
		if (
			await run([
				{
					label: `Circumference → ${newCirc} mm`,
					write: () => app.writeCircumferenceVerified(newCirc)
				}
			])
		) {
			snackbar(`Circumference set to ${newCirc} mm`);
			await app.readAll();
		}
	}

	async function applyFullUnlock() {
		if (!precheck()) return;
		const ok = await confirmAction({
			title: 'Apply full unlock?',
			message: `Writes the 28 mph speed class, raises drive parameter 0x10 to 28, and sets the wheel circumference to ${newCirc} mm (≈ ${speed(newCutoffKmh, 0)} real cutoff).\n\n${speedoNote()}\n\n${originalReminder()}\n\n${LEGAL_NOTE}`,
			confirmText: 'Unlock',
			force: true
		});
		if (!ok) return;
		if (
			await run([
				{ label: 'Speed class → 28mph', write: () => app.device.writeSpeedClass('28mph') },
				{
					label: 'Drive param 0x10 → [28,28,125,5,5,50,28]',
					write: () => app.device.writeDriveParam(0x10, new Uint8Array([28, 28, 125, 5, 5, 50, 28]))
				},
				{
					label: `Circumference → ${newCirc} mm`,
					write: () => app.writeCircumferenceVerified(newCirc)
				}
			])
		) {
			snackbar(`Unlocked — assist to ≈ ${speed(newCutoffKmh, 0)}`);
			await app.readAll();
		}
	}

	async function restoreCircumference() {
		const ok = await confirmAction({
			title: 'Restore original circumference?',
			message: `Writes ${original} mm back to the bike. Your display will read true speed again.`,
			confirmText: 'Restore'
		});
		if (!ok) return;
		if (
			await run([
				{
					label: `Circumference → ${original} mm`,
					write: () => app.writeCircumferenceVerified(original)
				}
			])
		) {
			snackbar(`Circumference restored to ${original} mm`);
			await app.readAll();
		}
	}

	async function restoreAll() {
		const ok = await confirmAction({
			title: 'Restore stock settings?',
			message: `Writes the 20 mph speed class, stock drive parameter 0x10, and your original ${original} mm wheel circumference.`,
			confirmText: 'Restore'
		});
		if (!ok) return;
		if (
			await run([
				{ label: 'Speed class → 20mph', write: () => app.device.writeSpeedClass('20mph') },
				{
					label: 'Drive param 0x10 → [20,20,125,5,5,50,20]',
					write: () => app.device.writeDriveParam(0x10, new Uint8Array([20, 20, 125, 5, 5, 50, 20]))
				},
				{
					label: `Circumference → ${original} mm`,
					write: () => app.writeCircumferenceVerified(original)
				}
			])
		) {
			snackbar('Restored to stock');
			await app.readAll();
		}
	}
</script>

<div class="page narrow">
	{#if !settings.unlockDisclaimerAccepted}
		<UnlockDisclaimer />
	{:else if !app.connected}
		<NotConnected message="Connect your bike to unlock its assist speed." />
	{:else}
		<div class="banner" role="note">
			<Icon icon={iconWarning} size={20} />
			<p>
				<strong>For off-road and private-land use.</strong> Raising assist above your local legal
				limit can make the bike illegal on public roads and void warranty and insurance.
			</p>
		</div>

		{#if app.bike}
			<OriginalCircumference />
		{/if}

		<section class="card target">
			<ConnectedButtons>
				<Button variant="filled" label>
					<input type="radio" name="unlock-mode" value="speed" bind:group={mode} />
					By target speed
				</Button>
				<Button variant="filled" label>
					<input type="radio" name="unlock-mode" value="mm" bind:group={mode} />
					Exact circumference
				</Button>
			</ConnectedButtons>

			{#if mode === 'speed'}
				<div class="target-head">
					<span class="eyebrow">Target assist cutoff (real speed)</span>
					<div class="big">
						<span class="big-num">{speedValue(targetKmh, 0)}</span>
						<span class="big-unit">{unitLabel()}</span>
					</div>
					<span class="muted">{speedAlt(targetKmh, 1)}</span>
				</div>

				<div class="slider">
					<Slider
						bind:value={targetKmh}
						min={MIN_KMH}
						max={MAX_KMH}
						step={1}
						size="s"
						format={(n) => speedValue(n, 0)}
					/>
					<div class="ticks muted">
						<span>{speed(MIN_KMH, 0)}</span>
						<span>{speed(MAX_KMH, 0)}</span>
					</div>
				</div>
			{:else}
				<div class="exact">
					<TextFieldOutlined
						label="Wheel circumference (mm)"
						bind:value={exactMm}
						inputmode="numeric"
						error={!newCircValid}
					/>
					<span class="muted">
						{newCircValid
							? `Real assist cutoff ≈ ${speed(newCutoffKmh, 1)}`
							: `Enter a whole number between ${CIRC_MIN} and ${CIRC_MAX}.`}
					</span>
				</div>
			{/if}

			<div class="results">
				<div class="result">
					<span class="result-label">New circumference</span>
					<span class="result-value accent">{newCircValid ? `${newCirc} mm` : '—'}</span>
					{#if mode === 'speed'}
						<span class="mono muted">{original} × {motorLimitKmh.toFixed(1)} ÷ {targetKmh}</span>
					{:else}
						<span class="muted">entered manually</span>
					{/if}
				</div>
				<div class="result">
					<span class="result-label">Display shows</span>
					<span class="result-value" class:warn-text={displayRatio < 0.99}>{pct(displayRatio)}</span>
					<span class="muted">of your real speed</span>
				</div>
				<div class="result">
					<span class="result-label">On the bike now</span>
					<span class="result-value">{currentCirc} mm</span>
					<span class="muted">
						{app.circModified
							? `Modified · real cutoff ≈ ${speed(app.effectiveCutoffKmh, 0)}`
							: 'Original'}
					</span>
				</div>
			</div>

			{#if !originalNoted}
				<p class="gate-note">
					Confirm you’ve written down your original circumference above before writing a new one.
				</p>
			{/if}

			<div class="actions">
				<Button
					variant="filled"
					size="m"
					iconType="left"
					onclick={applyFullUnlock}
					disabled={busy || !newCircValid || !originalNoted}
				>
					<Icon icon={iconLockOpen} />
					Apply full unlock
				</Button>
				<Button
					variant="tonal"
					size="m"
					iconType="left"
					onclick={applyCircumference}
					disabled={busy || !newCircValid || !originalNoted}
				>
					<Icon icon={iconTire} />
					Circumference only
				</Button>
			</div>
		</section>

		{#if newCircValid && displayRatio < 0.99}
			<section class="card speedo">
				<div class="speedo-head">
					<Icon icon={iconSpeedo} size={22} />
					<h2>Your displayed speed will be wrong</h2>
				</div>
				<p class="muted">
					With {newCirc} mm stored, the bike thinks each wheel turn covers {pct(displayRatio)} of the
					real distance. Everything that uses the bike’s own speed sensor reads about
					<strong>{pct(1 - displayRatio)} low</strong>: the display, odometer and trip distance, the
					Specialized app, range estimates, and rides recorded from the bike.
				</p>
				<div class="table-wrap">
					<table class="data compare">
						<thead>
							<tr>
								<th>You’re really going</th>
								<th>Display shows</th>
							</tr>
						</thead>
						<tbody>
							{#each examples as ex (ex.real)}
								<tr>
									<td>{speed(ex.real, 0)}</td>
									<td>{speed(ex.shown, 1)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<p class="muted">
					To get real speed, divide what the display shows by {displayRatio.toFixed(2)} — or use a
					GPS bike computer or your phone.
				</p>
			</section>
		{/if}

		<section class="card how">
			<h2>How it works</h2>
			<p class="muted">
				The motor has a hard assist limit of {speed(motorLimitKmh)} built into its firmware, and that
				can’t be changed. But the motor doesn’t measure speed directly — it counts wheel turns and
				multiplies by the stored wheel circumference. Store a smaller circumference and it
				under-estimates your speed, so the firmware limit is reached at a higher real speed. This is
				the same trick hardware speed dongles use.
			</p>
			<p class="muted">
				<strong>Full unlock</strong> also switches the display to the 28 mph class and raises drive
				parameter 0x10 so the rest of the system agrees.
			</p>
			<div class="limit-row">
				<span class="muted">Motor firmware limit</span>
				<span>{speed(motorLimitKmh)} · read-only</span>
			</div>
		</section>

		<section class="card restore">
			<div>
				<h2>Back to stock</h2>
				<p class="muted">
					Restores your original {original} mm circumference. “Restore all” also resets the speed
					class to 20 mph and drive parameter 0x10.
				</p>
			</div>
			<div class="restore-actions">
				<Button
					variant="text"
					onclick={restoreCircumference}
					disabled={busy || !app.circModified}
				>
					Circumference only
				</Button>
				<Button variant="outlined" iconType="left" onclick={restoreAll} disabled={busy}>
					<Icon icon={iconRestore} />
					Restore all
				</Button>
			</div>
		</section>

		<section class="notes">
			<div class="notes-head">
				<Icon icon={iconWarning} size={20} />
				<h2>Disclaimer</h2>
			</div>
			<ul>
				<li>
					E-bike assist limits are set by law (e.g. 25 km/h in the EU, UK and Australia; 20 or 28
					mph by class in the US). Above them, the bike may legally be a moped or motor vehicle
					requiring registration, insurance and a licence.
				</li>
				<li>Modifying the assist limit may void your Specialized warranty and your insurance.</li>
				<li>
					Higher assist speeds put more load on the motor, battery, brakes and tyres, and reduce
					range. Ride within the limits of your bike and your ability.
				</li>
				<li>
					Your speedometer, odometer and anything recorded from the bike will read low — use GPS for
					real speed.
				</li>
				<li>Keep your original wheel circumference written down so you can always restore it.</li>
				<li>Firmware updates from Specialized may overwrite these values.</li>
				<li>
					Despecialized is unofficial, not affiliated with Specialized, and provided as-is without
					warranty. You use it at your own risk.
				</li>
			</ul>
			<Button variant="text" onclick={() => (settings.unlockDisclaimerAccepted = false)}>
				Review full disclaimer
			</Button>
		</section>
	{/if}
</div>

<style>
	.narrow {
		max-width: 48rem;
	}

	.card {
		padding: 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		background: var(--m3c-surface-container-low);

		h2 {
			@apply --m3-title-medium;
			margin: 0 0 0.5rem;
		}

		p {
			@apply --m3-body-medium;
			margin: 0;
		}
	}

	.target {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
		background:
			radial-gradient(
				90% 80% at 50% 0%,
				color-mix(in oklab, var(--m3c-primary) 16%, transparent),
				transparent 70%
			),
			var(--m3c-surface-container-low);
	}

	.target-head {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.125rem;
		@apply --m3-body-medium;
	}

	.eyebrow {
		@apply --m3-label-large;
		color: var(--m3c-on-surface-variant);
	}

	.big {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}

	.big-num {
		@apply --m3-display-large;
		font-weight: 600;
		color: var(--m3c-primary);
		font-variant-numeric: tabular-nums;
	}

	.big-unit {
		@apply --m3-title-large;
		color: var(--m3c-on-surface-variant);
	}

	.slider {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.ticks {
		display: flex;
		justify-content: space-between;
		@apply --m3-label-medium;
	}

	.results {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.75rem;
	}

	.result {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		padding: 1rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);
		@apply --m3-body-small;
		min-width: 0;
	}

	.result-label {
		@apply --m3-label-medium;
		color: var(--m3c-on-surface-variant);
	}

	.result-value {
		@apply --m3-title-large;
		font-variant-numeric: tabular-nums;

		&.accent {
			color: var(--m3c-primary);
		}
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;

		> :global(*) {
			flex: 1 1 12rem;
		}
	}

	.limit-row {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--m3c-outline-variant);
		@apply --m3-body-medium;
	}

	.restore {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
	}

	.notes {
		padding: 1.25rem 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		border: 1px solid var(--m3c-outline-variant);
		color: var(--m3c-on-surface-variant);

		h2 {
			@apply --m3-title-small;
			margin: 0;
			color: var(--m3c-on-surface);
		}

		ul {
			@apply --m3-body-medium;
			margin: 0.75rem 0 0;
			padding-left: 1.25rem;
			display: flex;
			flex-direction: column;
			gap: 0.375rem;
		}
	}

	.banner {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		padding: 0.875rem 1.25rem;
		border-radius: var(--m3-shape-large);
		background: color-mix(in oklab, var(--warn) 14%, var(--m3c-surface));
		color: var(--warn);

		p {
			@apply --m3-body-medium;
			margin: 0;
			color: var(--m3c-on-surface);
		}

		> :global(svg) {
			flex-shrink: 0;
			margin-top: 0.125rem;
		}
	}

	.exact {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		@apply --m3-body-medium;
	}

	.warn-text {
		color: var(--warn);
	}

	.gate-note {
		@apply --m3-body-medium;
		margin: 0;
		color: var(--warn);
	}

	.speedo {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		outline: 1px solid color-mix(in oklab, var(--warn) 35%, transparent);

		h2 {
			margin: 0;
		}

		strong {
			color: var(--m3c-on-surface);
		}
	}

	.speedo-head {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		color: var(--warn);

		h2 {
			color: var(--m3c-on-surface);
		}
	}

	.compare {
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);
		font-variant-numeric: tabular-nums;
	}

	.restore-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.how p + p {
		margin-top: 0.75rem;
	}

	.notes ul {
		margin-bottom: 0.5rem;
	}

	.notes-head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--warn);
	}

	@media (width < 37.5rem) {
		.results {
			grid-template-columns: 1fr;
		}

		.card {
			padding: 1.25rem;
		}
	}
</style>
