<script lang="ts">
	import { app } from '#lib/state.svelte';
	import { ORIGINAL_CIRCUMFERENCE } from '#lib/dayton';
	import { Button, Card } from 'm3-svelte';

	async function connectAndRead() {
		if (!app.connected) {
			await app.connect();
		}
		await app.readAll();
	}
</script>

<div class="page">
	<h1 class="page-title">Dashboard</h1>

	{#if !app.connected}
		<Card variant="filled">
			<div class="connect-prompt">
				<span class="material-symbols-outlined big-icon">usb</span>
				<h2>Connect your TCDW2</h2>
				<p>Plug in via USB-C and click Connect to read your bike's configuration.</p>
				<p class="hint">
					Requires Chrome/Edge with WebHID support. No drivers needed.
				</p>
				<Button variant="filled" onclick={connectAndRead}>
					<span class="material-symbols-outlined">cable</span>
					Connect & Read
				</Button>
			</div>
		</Card>
	{:else if !app.bike}
		<Card variant="filled">
			<div class="connect-prompt">
				<span class="material-symbols-outlined big-icon">sync</span>
				<h2>Device Connected</h2>
				<p>Ready to read device state.</p>
				<Button variant="filled" onclick={() => app.readAll()}>
					<span class="material-symbols-outlined">download</span>
					Read All
				</Button>
			</div>
		</Card>
	{:else}
		<div class="dashboard-grid">
			<Card variant="elevated">
				<div class="stat-card">
					<span class="stat-label">Bike</span>
					<span class="stat-value">{app.bike.bikeSerial}</span>
					<span class="stat-sub">{app.bike.modelYear} · {app.bike.category}</span>
				</div>
			</Card>

			<Card variant="elevated">
				<div class="stat-card">
					<span class="stat-label">Speed Class</span>
					<span class="stat-value accent">{app.bike.speedClass}</span>
					<span class="stat-sub">HMI string (cmd 0x08)</span>
				</div>
			</Card>

			<Card variant="elevated">
				<div class="stat-card">
					<span class="stat-label">Motor Limit</span>
					<span class="stat-value">
						{app.bike.motorSpeedLimitKmh.toFixed(1)} km/h
					</span>
					<span class="stat-sub">
						{(app.bike.motorSpeedLimitKmh / 1.60934).toFixed(1)} mph · firmware limit (read-only)
					</span>
				</div>
			</Card>

			<Card variant="elevated">
				<div class="stat-card">
					<span class="stat-label">Wheel Circumference</span>
					<span class="stat-value" class:modified={app.bike.wheelCircumference !== ORIGINAL_CIRCUMFERENCE}>
						{app.bike.wheelCircumference}mm
					</span>
					<span class="stat-sub">
						{#if app.bike.wheelCircumference !== ORIGINAL_CIRCUMFERENCE}
							original: {ORIGINAL_CIRCUMFERENCE}mm · modified
						{:else}
							stock value
						{/if}
					</span>
				</div>
			</Card>

			<Card variant="elevated">
				<div class="stat-card">
					<span class="stat-label">Effective Assist Cutoff</span>
					<span class="stat-value accent">
						{app.bike.effectiveCutoffKmh.toFixed(1)} km/h
					</span>
					<span class="stat-sub">
						{(app.bike.effectiveCutoffKmh / 1.60934).toFixed(1)} mph actual speed
					</span>
				</div>
			</Card>

			<Card variant="elevated">
				<div class="stat-card">
					<span class="stat-label">Motor Firmware</span>
					<span class="stat-value small">{app.bike.motorFirmware}</span>
					<span class="stat-sub">serial: {app.bike.motorSerial}</span>
				</div>
			</Card>
		</div>

		<div class="actions">
			<Button variant="tonal" onclick={() => app.readAll()}>
				<span class="material-symbols-outlined">refresh</span>
				Refresh
			</Button>
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 960px;
	}

	.page-title {
		@apply --m3-headline-medium;
		color: var(--m3c-on-surface);
		margin: 0 0 1.5rem;
	}

	.connect-prompt {
		padding: 3rem 2rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
	}

	.connect-prompt h2 {
		@apply --m3-title-large;
		margin: 0;
	}

	.connect-prompt p {
		@apply --m3-body-medium;
		color: var(--m3c-on-surface-variant);
		margin: 0;
		max-width: 400px;
	}

	.connect-prompt .hint {
		@apply --m3-label-small;
		opacity: 0.6;
	}

	.big-icon {
		font-size: 48px;
		color: var(--m3c-primary);
	}

	.dashboard-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 1rem;
	}

	.stat-card {
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.stat-label {
		@apply --m3-label-medium;
		color: var(--m3c-on-surface-variant);
	}

	.stat-value {
		@apply --m3-headline-small;
		color: var(--m3c-on-surface);
		word-break: break-all;
	}

	.stat-value.small {
		@apply --m3-title-small;
	}

	.stat-value.accent {
		color: var(--m3c-primary);
	}

	.stat-value.modified {
		color: var(--m3c-tertiary);
	}

	.stat-sub {
		@apply --m3-label-small;
		color: var(--m3c-on-surface-variant);
	}

	.actions {
		margin-top: 1.5rem;
	}
</style>
