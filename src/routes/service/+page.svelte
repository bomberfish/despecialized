<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { Icon } from 'm3-svelte';
	import iconHandyman from '@ktibow/iconset-material-symbols/handyman';
	import iconChevron from '@ktibow/iconset-material-symbols/chevron-right';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { SERVICE_TOOLS } from '#lib/service-tools.js';
	import {
		SYSTEM_STATUS_BITS,
		plausibleTime,
		readServiceActivity,
		readSystemStatus,
		type Probe,
		type ServiceActivity
	} from '#lib/service.js';

	const tools = $derived(SERVICE_TOOLS.filter((t) => !t.expert || settings.expertMode));
	const battery = $derived(app.bike?.battery);

	let status = $state<Probe<number> | null>(null);
	let reminder = $state<Probe<ServiceActivity> | null>(null);

	onMount(async () => {
		status = await readSystemStatus(app.device);
		reminder = await readServiceActivity(app.device);
	});

	const due = $derived(
		reminder?.status === 'ok' && reminder.value.active ? plausibleTime(reminder.value.dueDate) : null
	);
</script>

<section class="intro">
	<div class="intro-icon"><Icon icon={iconHandyman} size={28} /></div>
	<div>
		<h2>Service your own bike</h2>
		<p>
			Read diagnostics, check battery health, tune assist, calibrate the motor and clear service
			reminders — the same jobs a dealer does with Turbo Studio, from your own browser, without
			needing anyone’s permission. It’s your bike.
		</p>
	</div>
</section>

<section class="summary">
	<div class="stat">
		<span class="k">Battery health</span>
		<span class="v">{battery?.soh != null ? `${battery.soh}%` : '—'}</span>
		<span class="s">
			{battery?.cycles != null ? `${battery.cycles} charge cycles` : 'Not reported'}
		</span>
	</div>
	<div class="stat">
		<span class="k">Charge</span>
		<span class="v">{battery?.soc != null ? `${battery.soc}%` : '—'}</span>
		<span class="s">
			{battery?.maxSoc != null && battery.maxSoc < 100
				? `Limited to ${battery.maxSoc}%`
				: (battery?.model ?? 'Main battery')}
		</span>
	</div>
	<div class="stat">
		<span class="k">Service reminder</span>
		<span class="v">
			{#if reminder?.status === 'ok'}
				{reminder.value.active ? (due ? due.toLocaleDateString() : 'Active') : 'None'}
			{:else if reminder}—{:else}…{/if}
		</span>
		<span class="s">
			{reminder?.status === 'unsupported' ? 'Not supported on this bike' : 'Next dealer service'}
		</span>
	</div>
	<div class="stat">
		<span class="k">Display protocol</span>
		<span class="v">{app.bike ? `USB ${app.bike.usbProtocolVer}` : '—'}</span>
		<span class="s">{app.bike ? `BLE ${app.bike.bleProtocolVer}` : ''}</span>
	</div>
</section>

{#if status?.status === 'ok'}
	<div class="flags">
		{#each SYSTEM_STATUS_BITS as flag (flag.bit)}
			{#if status.value & flag.bit}
				<span class="badge {flag.tone}">{flag.label}</span>
			{/if}
		{/each}
	</div>
{/if}

<div class="tools">
	{#each tools as tool (tool.slug)}
		<a class="tool" href={resolve(`/service/${tool.slug}`)}>
			<div class="tool-icon"><Icon icon={tool.icon} size={24} /></div>
			<div class="tool-text">
				<strong>
					{tool.title}
					{#if tool.expert}<span class="badge warn">Expert</span>{/if}
				</strong>
				<span class="muted">{tool.summary}</span>
			</div>
			<Icon icon={iconChevron} size={24} />
		</a>
	{/each}
</div>

<p class="footnote muted">
	Service tools talk to the display with the same commands Turbo Studio uses. Write operations ask
	for confirmation; riskier ones are hidden until you turn on
	<a href={resolve('/settings')}>Expert mode</a> in Settings.
</p>

<style>
	.intro {
		display: flex;
		gap: 1rem;
		padding: 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		background:
			radial-gradient(
				90% 120% at 0% 0%,
				color-mix(in oklab, var(--m3c-primary) 18%, transparent),
				transparent 70%
			),
			var(--m3c-surface-container-low);

		h2 {
			@apply --m3-title-large;
			margin: 0 0 0.375rem;
		}

		p {
			@apply --m3-body-medium;
			margin: 0;
			color: var(--m3c-on-surface-variant);
		}
	}

	.intro-icon {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 3.5rem;
		height: 3.5rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-primary);
		color: var(--m3c-on-primary);
	}

	.summary {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		gap: 0.75rem;
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		padding: 1rem 1.25rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container-low);

		.k {
			@apply --m3-label-medium;
			color: var(--m3c-on-surface-variant);
		}

		.v {
			@apply --m3-headline-small;
			font-variant-numeric: tabular-nums;
		}

		.s {
			@apply --m3-body-small;
			color: var(--m3c-on-surface-variant);
		}
	}

	.flags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.tools {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
		gap: 0.75rem;
	}

	.tool {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 1.125rem 1.25rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container-low);
		color: var(--m3c-on-surface);
		text-decoration: none;
		transition: background-color var(--m3-easing-fast);

		&:hover {
			background: var(--m3c-surface-container);
		}

		> :global(svg) {
			color: var(--m3c-on-surface-variant);
			flex-shrink: 0;
		}
	}

	.tool-icon {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		flex-shrink: 0;
		border-radius: var(--m3-shape-medium);
		background: var(--m3c-secondary-container);
		color: var(--m3c-on-secondary-container);
	}

	.tool-text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		@apply --m3-body-small;

		strong {
			@apply --m3-title-small;
			display: flex;
			align-items: center;
			gap: 0.5rem;
		}
	}

	.footnote {
		@apply --m3-body-small;
		margin: 0;

		a {
			color: var(--m3c-primary);
		}
	}

	@media (width < 37.5rem) {
		.intro {
			flex-direction: column;
			padding: 1.25rem;
		}

		.tools {
			grid-template-columns: 1fr;
		}
	}
</style>
