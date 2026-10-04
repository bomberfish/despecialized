<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Icon } from 'm3-svelte';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconRadar from '@ktibow/iconset-material-symbols/radar';
	import iconRemote from '@ktibow/iconset-material-symbols/settings-remote';
	import iconHub from '@ktibow/iconset-material-symbols/hub';
	import iconCycle from '@ktibow/iconset-material-symbols/cycle';
	import iconSensors from '@ktibow/iconset-material-symbols/sensors';
	import iconBattery from '@ktibow/iconset-material-symbols/battery-full';
	import iconDisplay from '@ktibow/iconset-material-symbols/developer-board-outline';
	import iconMotor from '@ktibow/iconset-material-symbols/settings-motion-mode';
	import type { IconifyIcon } from '@iconify/types';
	import { app } from '#lib/state.svelte.js';
	import { readBattery, scanComponents, type ComponentScan } from '#lib/service.js';

	const ICONS: Record<string, IconifyIcon> = {
		radar: iconRadar,
		remote: iconRemote,
		sjb: iconHub,
		enviolo: iconCycle,
		torque: iconSensors
	};

	let scans = $state<ComponentScan[] | null>(null);
	let extender = $state<boolean | null>(null);

	async function scan() {
		await app.task('Component scan', async () => {
			scans = await scanComponents(app.device, app.bike?.usbProtocolVer ?? 0);
			extender = (await readBattery(app.device, 1)).present;
			const found = scans.filter((s) => s.status === 'detected').length;
			app.log('success', `Component scan: ${found} peripheral${found === 1 ? '' : 's'} found`);
		}, { wait: true });
	}

	onMount(scan);

	const core = $derived(
		app.bike
			? [
					{ icon: iconDisplay, name: 'Display (TCDW2)', detail: `HW ${app.bike.hwVersion || '?'} · serial ${app.bike.hmiSerial || '?'}` },
					{ icon: iconMotor, name: 'Motor', detail: `FW ${app.bike.motorFirmware || '?'} · serial ${app.bike.motorSerial || '?'}` },
					{
						icon: iconBattery,
						name: 'Main battery',
						detail: app.bike.battery?.present
							? `${app.bike.battery.model ?? 'Battery'} · FW ${app.bike.battery.firmware ?? '?'}`
							: 'Not reported'
					}
				]
			: []
	);
</script>

<section class="panel">
	<div class="panel-head">
		<h2>Core system</h2>
		<Button variant="tonal" iconType="left" onclick={scan} disabled={app.busy}>
			<Icon icon={iconRefresh} />
			Rescan
		</Button>
	</div>
	<ul class="list">
		{#each core as c (c.name)}
			<li>
				<span class="icon"><Icon icon={c.icon} size={22} /></span>
				<div><strong>{c.name}</strong><span class="muted">{c.detail}</span></div>
				<span class="badge ok">Detected</span>
			</li>
		{/each}
		<li>
			<span class="icon"><Icon icon={iconBattery} size={22} /></span>
			<div><strong>Range extender</strong><span class="muted">Optional second battery</span></div>
			<span class="badge" class:ok={extender}>{extender == null ? '…' : extender ? 'Detected' : 'Not fitted'}</span>
		</li>
	</ul>
</section>

<section class="panel">
	<h2>Accessories & sensors</h2>
	<p>Parts connected to the display. Turbo Studio only asks for some of them on newer display firmware.</p>
	{#if !scans}
		<p class="unsupported">Scanning…</p>
	{:else}
		<ul class="list">
			{#each scans as s (s.key)}
				<li class:dim={s.status !== 'detected'}>
					<span class="icon"><Icon icon={ICONS[s.key]} size={22} /></span>
					<div>
						<strong>{s.name}</strong>
						{#if s.status === 'detected'}
							<span class="details">
								{#each s.details as d (d.label)}
									<span><span class="muted">{d.label}</span> {d.value}</span>
								{/each}
							</span>
						{:else}
							<span class="muted">{s.note ?? (s.status === 'absent' ? 'Not connected' : 'Not supported')}</span>
						{/if}
					</div>
					<span class="badge" class:ok={s.status === 'detected'}>
						{s.status === 'detected' ? 'Detected' : s.status === 'skipped' ? 'Not supported' : 'Not found'}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;

		li {
			display: flex;
			align-items: center;
			gap: 1rem;
			padding: 0.875rem 1rem;
			border-radius: var(--m3-shape-large);
			background: var(--m3c-surface-container);

			&.dim .icon {
				opacity: 0.5;
			}

			> div {
				display: flex;
				flex-direction: column;
				gap: 0.125rem;
				flex: 1;
				min-width: 0;
				@apply --m3-body-small;
			}

			strong {
				@apply --m3-title-small;
			}
		}
	}

	.icon {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		flex-shrink: 0;
		border-radius: var(--m3-shape-full);
		background: var(--m3c-secondary-container);
		color: var(--m3c-on-secondary-container);
	}

	.details {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		@apply --m3-body-medium;
		overflow-wrap: anywhere;
	}
</style>
