<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Chip, Icon, Slider, snackbar } from 'm3-svelte';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconInfo from '@ktibow/iconset-material-symbols/info-outline';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage } from '#lib/dayton.js';
	import { readBattery, writeChargeLimit, type BatteryInfo } from '#lib/service.js';

	const SLOTS = [
		{ index: 0 as const, name: 'Main battery' },
		{ index: 1 as const, name: 'Range extender' }
	];

	let batteries = $state<(BatteryInfo | null)[]>([null, null]);
	let loading = $state(false);
	let limits = $state<number[]>([100, 100]);

	async function load() {
		loading = true;
		await app.task('Battery read', async () => {
			for (const { index } of SLOTS) {
				const info = await readBattery(app.device, index);
				batteries[index] = info;
				if (info.maxSoc) limits[index] = info.maxSoc;
			}
			app.log('success', 'Battery info read');
		}, { wait: true });
		loading = false;
	}

	onMount(load);

	async function applyLimit(index: 0 | 1) {
		const v = limits[index];
		const ok = await confirmAction({
			title: v >= 100 ? 'Remove charge limit?' : `Limit charging to ${v}%?`,
			message:
				v >= 100
					? 'The battery will charge to full again.'
					: `The battery will stop charging at ${v}%. Keeping a lithium battery below full when it’s stored or used for short rides can slow down its ageing. You’ll get less range per charge.`,
			confirmText: 'Set limit'
		});
		if (!ok) return;
		await app.task('Charge limit', async () => {
			const res = await writeChargeLimit(app.device, index, v);
			if (!res.ok) throw new Error(errorMessage(res.error));
			app.log('success', `Charge limit set to ${v}%`);
			snackbar(v >= 100 ? 'Charge limit removed' : `Charging limited to ${v}%`);
			batteries[index] = await readBattery(app.device, index);
		});
	}

	const health = (soh: number) => (soh >= 80 ? 'Good' : soh >= 60 ? 'Worn' : 'Replace soon');
</script>

{#each SLOTS as slot (slot.index)}
	{@const b = batteries[slot.index]}
	{#if slot.index === 0 || b?.present}
		<section class="panel">
			<div class="panel-head">
				<h2>{slot.name}</h2>
				{#if slot.index === 0}
					<Button variant="tonal" iconType="left" onclick={load} disabled={app.busy}>
						<Icon icon={iconRefresh} />
						{loading ? 'Reading…' : 'Refresh'}
					</Button>
				{/if}
			</div>

			{#if !b}
				<p class="unsupported">{loading ? 'Reading battery…' : 'Not read yet.'}</p>
			{:else if !b.present}
				<p class="unsupported">No battery detected in this slot.</p>
			{:else}
				{#if b.soh != null}
					<div class="health">
						<div class="ring" style:--p={b.soh}>
							<span>{b.soh}<small>%</small></span>
						</div>
						<div>
							<span class="health-label">State of health · {health(b.soh)}</span>
							<p class="muted">
								How much of its original capacity the battery still holds. Batteries are usually
								considered worn out around 70–80%.
							</p>
						</div>
					</div>
				{/if}

				<div class="kv">
					{#if b.soc != null}<div><span class="k">Charge</span><span class="v">{b.soc}%</span></div>{/if}
					{#if b.cycles != null}<div><span class="k">Charge cycles</span><span class="v">{b.cycles}</span></div>{/if}
					{#if b.fullCapacity != null}<div><span class="k">Full capacity</span><span class="v">{b.fullCapacity}</span></div>{/if}
					{#if b.model}<div><span class="k">Model</span><span class="v">{b.model}</span></div>{/if}
					{#if b.firmware}<div><span class="k">Firmware</span><span class="v">{b.firmware}</span></div>{/if}
					{#if b.hardware}<div><span class="k">Hardware</span><span class="v">{b.hardware}</span></div>{/if}
					{#if b.serial}<div><span class="k">Serial</span><span class="v mono">{b.serial}</span></div>{/if}
					{#if b.type != null}<div><span class="k">Type</span><span class="v">{b.type}</span></div>{/if}
				</div>

				{#if settings.showRaw && Object.keys(b.raw).length}
					<details class="raw">
						<summary>Raw replies</summary>
						<table class="data">
							<tbody>
								{#each Object.entries(b.raw) as [sub, hex] (sub)}
									<tr><td class="mono muted">0x{Number(sub).toString(16).padStart(2, '0')}</td><td class="mono">{hex}</td></tr>
								{/each}
							</tbody>
						</table>
					</details>
				{/if}
			{/if}
		</section>

		{#if b?.present}
			<section class="panel">
				<div class="panel-head">
					<h2>Charge limit</h2>
					<span class="badge" class:accent={b.maxSoc != null && b.maxSoc < 100}>
						{b.maxSoc == null ? 'Unknown' : b.maxSoc >= 100 ? 'No limit' : `Currently ${b.maxSoc}%`}
					</span>
				</div>
				{#if b.maxSoc == null}
					<p class="unsupported">This battery doesn’t report a charge limit.</p>
				{:else}
					<p>
						Stop charging before full to reduce wear. Many riders use 80% day to day and charge to
						100% before a long ride.
					</p>
					<div class="limit">
						<span class="limit-value">{limits[slot.index] >= 100 ? 'Full' : `${limits[slot.index]}%`}</span>
						<Slider bind:value={limits[slot.index]} min={50} max={100} step={5} size="s" />
					</div>
					<div class="panel-actions">
						{#each [80, 90, 100] as preset (preset)}
							<Chip
								variant="general"
								selected={limits[slot.index] === preset}
								onclick={() => (limits[slot.index] = preset)}
							>
								{preset === 100 ? 'No limit' : `${preset}%`}
							</Chip>
						{/each}
						<span class="spacer"></span>
						<Button
							variant="filled"
							onclick={() => applyLimit(slot.index)}
							disabled={app.busy || limits[slot.index] === b.maxSoc}
						>
							Apply
						</Button>
					</div>
				{/if}
			</section>
		{/if}
	{/if}
{/each}

<div class="callout">
	<Icon icon={iconInfo} size={20} />
	<p>
		Battery shutdown (BMS shutdown, used before shipping a battery) isn’t available yet — it needs
		a per-model CAN address that hasn’t been documented.
	</p>
</div>

<style>
	.health {
		display: flex;
		align-items: center;
		gap: 1.25rem;

		p {
			@apply --m3-body-small;
			margin: 0.25rem 0 0;
		}
	}

	.health-label {
		@apply --m3-title-small;
	}

	.ring {
		--p: 0;
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 5.5rem;
		height: 5.5rem;
		border-radius: 50%;
		background:
			radial-gradient(closest-side, var(--m3c-surface-container-low) 78%, transparent 80%),
			conic-gradient(var(--m3c-primary) calc(var(--p) * 1%), var(--m3c-surface-container-highest) 0);

		span {
			@apply --m3-title-large;
			font-variant-numeric: tabular-nums;
		}

		small {
			@apply --m3-label-medium;
			color: var(--m3c-on-surface-variant);
		}
	}

	.limit {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.limit-value {
		@apply --m3-headline-medium;
		color: var(--m3c-primary);
		font-variant-numeric: tabular-nums;
	}

	.spacer {
		flex: 1;
	}

	.raw summary {
		@apply --m3-label-large;
		cursor: pointer;
		color: var(--m3c-on-surface-variant);
	}
</style>
