<script lang="ts">
	import { Button, Icon, LoadingIndicator } from 'm3-svelte';
	import iconUsb from '@ktibow/iconset-material-symbols/usb';
	import iconBlock from '@ktibow/iconset-material-symbols/block';
	import iconDownload from '@ktibow/iconset-material-symbols/download';
	import iconSpeed from '@ktibow/iconset-material-symbols/speed';
	import iconTire from '@ktibow/iconset-material-symbols/tire-repair-outline';
	import iconMemory from '@ktibow/iconset-material-symbols/memory-outline';
	import iconLabel from '@ktibow/iconset-material-symbols/label-outline';
	import iconBoard from '@ktibow/iconset-material-symbols/developer-board-outline';
	import iconVerified from '@ktibow/iconset-material-symbols/verified-outline';
	import iconHealth from '@ktibow/iconset-material-symbols/health-and-safety-outline';
	import iconBattery from '@ktibow/iconset-material-symbols/battery-charging-full';
	import iconHandyman from '@ktibow/iconset-material-symbols/handyman';
	import iconLockOpen from '@ktibow/iconset-material-symbols/lock-open-outline';
	import { resolve } from '$app/paths';
	import iconChecklist from '@ktibow/iconset-material-symbols/checklist';
	import iconChevron from '@ktibow/iconset-material-symbols/chevron-right';
	import { TESTED_BIKE } from '#lib/compatibility.js';
	import { app } from '#lib/state.svelte.js';
	import { isWebHidSupported } from '#lib/dayton.js';
	import { speed, speedAlt, speedValue, unitLabel } from '#lib/format.js';

	const supported = isWebHidSupported();

	const modified = $derived(app.circModified);
	// Dial fill relative to 60 km/h, the top of the unlock range.
	const gauge = $derived(Math.min(app.effectiveCutoffKmh / 60, 1));
</script>

<div class="page">
	{#if !supported}
		<section class="surface">
			<div class="empty-state">
				<div class="empty-icon"><Icon icon={iconBlock} size={36} /></div>
				<h2>This browser can’t talk to USB devices</h2>
				<p>
					Despecialized uses WebHID, which is available in Chrome, Edge and other Chromium-based
					desktop browsers.
				</p>
			</div>
		</section>
	{:else if !app.connected}
		<section class="hero-connect">
			<div class="hero-icon"><Icon icon={iconUsb} size={40} /></div>
			<h2>Connect your bike</h2>
			<p>
				Service, diagnose and tune your Turbo from your browser — battery health, error logs, motor
				calibration and speed unlock. Just a USB-C cable: no dealer, account, app or drivers.
			</p>
			<Button
				variant="filled"
				size="m"
				iconType="left"
				onclick={() => app.connect()}
				disabled={app.connecting}
			>
				<Icon icon={iconUsb} />
				{app.connecting ? 'Connecting…' : 'Connect device'}
			</Button>
		</section>

		<ol class="steps">
			<li>
				<span class="step-num">1</span>
				<div>
					<strong>Plug in</strong>
					<span class="muted">Connect the TCDW2 display to this computer with a USB-C cable.</span>
				</div>
			</li>
			<li>
				<span class="step-num">2</span>
				<div>
					<strong>Pick the device</strong>
					<span class="muted">Choose it from the browser’s device list.</span>
				</div>
			</li>
			<li>
				<span class="step-num">3</span>
				<div>
					<strong>Check &amp; unlock</strong>
					<span class="muted">Your bike’s details load automatically. Head to Unlock when you’re ready.</span>
				</div>
			</li>
		</ol>

		<a class="compat-link" href={resolve('/compatibility')}>
			<Icon icon={iconChecklist} size={24} />
			<div>
				<strong>Will it work with my bike?</strong>
				<span class="muted">
					Tested on a {TESTED_BIKE}. Other bikes with the TCD-W 2 display should work too.
				</span>
			</div>
			<Icon icon={iconChevron} size={24} />
		</a>
	{:else if !app.bike}
		<section class="surface">
			<div class="empty-state">
				{#if app.busy}
					<LoadingIndicator size={64} aria-label="Reading device" />
					<h2>Reading your bike…</h2>
					<p>{Math.round((app.readProgress ?? 0) * 100)}% — this takes a few seconds.</p>
				{:else}
					<div class="empty-icon"><Icon icon={iconDownload} size={36} /></div>
					<h2>Device connected</h2>
					<p>Read the bike’s configuration to get started.</p>
					<Button variant="filled" iconType="left" onclick={() => app.readAll()}>
						<Icon icon={iconDownload} />
						Read device
					</Button>
				{/if}
			</div>
		</section>
	{:else}
		{@const bike = app.bike}
		<section class="hero">
			<div class="hero-text">
				<span class="eyebrow">Effective assist cutoff</span>
				<div class="big">
					<span class="big-num">{speedValue(app.effectiveCutoffKmh)}</span>
					<span class="big-unit">{unitLabel()}</span>
				</div>
				<span class="hero-sub">
					{speedAlt(app.effectiveCutoffKmh)} · real ground speed{modified
						? ` · display reads ${Math.round((bike.wheelCircumference / app.originalCirc) * 100)}%`
						: ''}
				</span>
				<div class="chips">
					{#if modified}
						<span class="badge accent">Unlocked</span>
					{:else}
						<span class="badge">Stock</span>
					{/if}
					<span class="badge">{bike.speedClass || 'Unknown class'}</span>
					{#if bike.activated}
						<span class="badge ok">Activated</span>
					{:else}
						<span class="badge warn">Not activated</span>
					{/if}
				</div>
				{#if modified}
					<p class="legal">
						Assist is unlocked above stock. Check that this is legal where you ride — it may also affect
						warranty and insurance.
					</p>
				{/if}
			</div>
			<div class="gauge" style:--fill={gauge}>
				<svg viewBox="0 0 120 120" aria-hidden="true">
					<circle class="track" cx="60" cy="60" r="50" pathLength="100" />
					<circle class="value" cx="60" cy="60" r="50" pathLength="100" />
				</svg>
				<Icon icon={iconSpeed} size={36} />
			</div>
			<div class="hero-actions">
				<Button variant="filled" iconType="left" href={resolve('/unlock')}>
					<Icon icon={iconLockOpen} />
					{modified ? 'Adjust unlock' : 'Unlock speed'}
				</Button>
			</div>
		</section>

		<h2 class="section-title">Bike</h2>
		<div class="grid">
			<div class="tile">
				<Icon icon={iconLabel} size={22} />
				<span class="tile-label">Bike serial</span>
				<span class="tile-value">{bike.bikeSerial || '—'}</span>
				<span class="tile-sub">{[bike.modelYear, bike.category].filter(Boolean).join(' · ') || '—'}</span>
			</div>
			<div class="tile">
				<Icon icon={iconSpeed} size={22} />
				<span class="tile-label">Motor limit</span>
				<span class="tile-value">{speed(bike.motorSpeedLimitKmh)}</span>
				<span class="tile-sub">{speedAlt(bike.motorSpeedLimitKmh)} · firmware, read-only</span>
			</div>
			<div class="tile" class:highlight={modified}>
				<Icon icon={iconTire} size={22} />
				<span class="tile-label">Wheel circumference</span>
				<span class="tile-value">{bike.wheelCircumference} mm</span>
				<span class="tile-sub">
					{modified
						? `Original is ${app.originalCirc} mm`
						: app.original?.confirmed
							? 'Original value'
							: 'Original — write this number down'}
				</span>
			</div>
		</div>

		{#if bike.battery?.present}
			{@const bat = bike.battery}
			<h2 class="section-title">Battery</h2>
			<div class="grid">
				<a class="tile link" href={resolve('/service/battery')}>
					<Icon icon={iconHealth} size={22} />
					<span class="tile-label">Battery health</span>
					<span class="tile-value">{bat.soh != null ? `${bat.soh}%` : '—'}</span>
					<span class="tile-sub">{bat.cycles != null ? `${bat.cycles} charge cycles` : 'State of health'}</span>
				</a>
				<a class="tile link" href={resolve('/service/battery')}>
					<Icon icon={iconBattery} size={22} />
					<span class="tile-label">Charge</span>
					<span class="tile-value">{bat.soc != null ? `${bat.soc}%` : '—'}</span>
					<span class="tile-sub">
						{bat.maxSoc != null && bat.maxSoc < 100 ? `Charging limited to ${bat.maxSoc}%` : (bat.model ?? 'Main battery')}
					</span>
				</a>
				<a class="tile link service" href={resolve('/service')}>
					<Icon icon={iconHandyman} size={22} />
					<span class="tile-label">Service</span>
					<span class="tile-value small">Diagnostics & tools</span>
					<span class="tile-sub">Logs, calibration, tune, service reminder</span>
				</a>
			</div>
		{/if}

		<h2 class="section-title">Electronics</h2>
		<div class="grid">
			<div class="tile">
				<Icon icon={iconMemory} size={22} />
				<span class="tile-label">Motor firmware</span>
				<span class="tile-value small">{bike.motorFirmware || '—'}</span>
				<span class="tile-sub">Serial {bike.motorSerial || '—'}</span>
			</div>
			<div class="tile">
				<Icon icon={iconBoard} size={22} />
				<span class="tile-label">Display (HMI)</span>
				<span class="tile-value small">{bike.hwVersion || '—'}</span>
				<span class="tile-sub">Serial {bike.hmiSerial || '—'}</span>
			</div>
			<div class="tile">
				<Icon icon={iconVerified} size={22} />
				<span class="tile-label">Protocol</span>
				<span class="tile-value small">USB {bike.usbProtocolVer} · BLE {bike.bleProtocolVer}</span>
				<span class="tile-sub">{bike.driveParams.size} drive parameters</span>
			</div>
		</div>
	{/if}
</div>

<style>
	/* ---- Not connected ---- */
	.hero-connect {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.75rem;
		padding: 3.5rem 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		background:
			radial-gradient(
				120% 90% at 50% 0%,
				color-mix(in oklab, var(--m3c-primary) 22%, transparent),
				transparent 70%
			),
			var(--m3c-surface-container-low);

		h2 {
			@apply --m3-headline-medium;
			margin: 0.5rem 0 0;
		}

		p {
			@apply --m3-body-large;
			color: var(--m3c-on-surface-variant);
			margin: 0 0 1rem;
			max-width: 28rem;
		}
	}

	.hero-icon {
		display: grid;
		place-items: center;
		width: 5.5rem;
		height: 5.5rem;
		border-radius: 1.75rem;
		background: var(--m3c-primary);
		color: var(--m3c-on-primary);
		box-shadow: 0 0 48px color-mix(in oklab, var(--m3c-primary) 45%, transparent);
	}

	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0.75rem;

		li {
			display: flex;
			gap: 1rem;
			padding: 1.25rem;
			border-radius: var(--m3-shape-large);
			background: var(--m3c-surface-container-low);
		}

		div {
			display: flex;
			flex-direction: column;
			gap: 0.25rem;
			@apply --m3-body-medium;
		}

		strong {
			@apply --m3-title-small;
		}
	}

	.compat-link {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 1rem 1.25rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container-low);
		color: var(--m3c-on-surface);
		text-decoration: none;
		transition: background-color var(--m3-easing-fast);

		&:hover {
			background: var(--m3c-surface-container);
		}

		> :global(svg:first-child) {
			color: var(--m3c-primary);
			flex-shrink: 0;
		}

		> :global(svg:last-child) {
			color: var(--m3c-on-surface-variant);
			flex-shrink: 0;
		}

		div {
			display: flex;
			flex-direction: column;
			flex: 1;
			@apply --m3-body-medium;
		}

		strong {
			@apply --m3-title-small;
		}
	}

	.step-num {
		@apply --m3-label-large;
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 2rem;
		height: 2rem;
		border-radius: var(--m3-shape-full);
		background: var(--m3c-secondary-container);
		color: var(--m3c-on-secondary-container);
	}

	/* ---- Connected ---- */
	.hero {
		display: grid;
		grid-template-columns: 1fr auto;
		grid-template-areas:
			'text gauge'
			'actions actions';
		gap: 1.5rem;
		padding: 1.75rem;
		border-radius: var(--m3-shape-extra-large);
		background:
			radial-gradient(
				80% 120% at 100% 0%,
				color-mix(in oklab, var(--m3c-primary) 20%, transparent),
				transparent 65%
			),
			var(--m3c-surface-container-low);
	}

	.hero-text {
		grid-area: text;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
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
		line-height: 1;
	}

	.big-unit {
		@apply --m3-title-large;
		color: var(--m3c-on-surface-variant);
	}

	.hero-sub {
		@apply --m3-body-medium;
		color: var(--m3c-on-surface-variant);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	.legal {
		@apply --m3-body-small;
		margin: 0.75rem 0 0;
		max-width: 26rem;
		color: var(--warn);
	}

	.gauge {
		grid-area: gauge;
		position: relative;
		display: grid;
		place-items: center;
		width: 8rem;
		height: 8rem;
		color: var(--m3c-primary);

		svg {
			position: absolute;
			inset: 0;
			transform: rotate(135deg);
		}

		circle {
			fill: none;
			stroke-width: 10;
			stroke-linecap: round;
		}

		.track {
			stroke: var(--m3c-surface-container-highest);
			stroke-dasharray: 75 100;
		}

		.value {
			stroke: var(--m3c-primary);
			stroke-dasharray: calc(75 * var(--fill)) 100;
			filter: drop-shadow(0 0 6px color-mix(in oklab, var(--m3c-primary) 60%, transparent));
			transition: stroke-dasharray 600ms var(--m3-timing-function-fast-spatial, ease-out);
		}
	}

	.hero-actions {
		grid-area: actions;
		display: flex;
		gap: 0.5rem;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
		gap: 0.75rem;
	}

	.tile {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		padding: 1.25rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container-low);
		color: var(--m3c-on-surface-variant);
		min-width: 0;

		> :global(svg) {
			color: var(--m3c-primary);
			margin-bottom: 0.5rem;
		}

		&.highlight {
			background: var(--m3c-primary-container-subtle, var(--m3c-surface-container));
			outline: 1px solid color-mix(in oklab, var(--m3c-primary) 40%, transparent);
		}
	}

	a.tile {
		text-decoration: none;
		transition: background-color var(--m3-easing-fast);

		&:hover {
			background: var(--m3c-surface-container);
		}

		&.service {
			background: var(--m3c-primary-container-subtle, var(--m3c-surface-container-low));
		}
	}

	.tile-label {
		@apply --m3-label-medium;
	}

	.tile-value {
		@apply --m3-title-large;
		color: var(--m3c-on-surface);
		overflow-wrap: anywhere;
		font-variant-numeric: tabular-nums;

		&.small {
			@apply --m3-title-medium;
		}
	}

	.tile-sub {
		@apply --m3-body-small;
	}

	@media (width < 37.5rem) {
		.hero {
			grid-template-columns: 1fr;
			grid-template-areas:
				'text'
				'actions';
			padding: 1.5rem;
		}

		.gauge {
			display: none;
		}

		.big-num {
			@apply --m3-display-medium;
			font-weight: 600;
		}
	}
</style>
