<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Icon, Switch, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconCheck from '@ktibow/iconset-material-symbols/check-circle-outline';
	import iconSchedule from '@ktibow/iconset-material-symbols/schedule';
	import iconSave from '@ktibow/iconset-material-symbols/save-outline';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage, hexString } from '#lib/dayton.js';
	import {
		plausibleTime,
		readActivation,
		readServiceActivity,
		timezonePayload,
		writeActivation,
		writeServiceActivity,
		writeTimestamp,
		writeTimezone,
		type Probe,
		type ServiceActivity
	} from '#lib/service.js';

	const DAY = 86400;

	let reminder = $state<Probe<ServiceActivity> | null>(null);
	let activation = $state<Probe<boolean> | null>(null);
	let clockRaw = $state<Uint8Array | null>(null);

	// The due date is either Unix seconds or days since 1970, depending on firmware.
	let unit = $state<'seconds' | 'days'>('seconds');
	let dueInput = $state('');
	let active = $state(false);
	let idInput = $state('');

	function toInputDate(d: Date) {
		return d.toISOString().slice(0, 10);
	}

	function hydrate(r: ServiceActivity) {
		const asSeconds = plausibleTime(r.dueDate);
		const asDays = r.dueDate > 0 && r.dueDate < 100000 ? new Date(r.dueDate * DAY * 1000) : null;
		unit = !asSeconds && asDays ? 'days' : 'seconds';
		const date = asSeconds ?? asDays;
		dueInput = date ? toInputDate(date) : '';
		active = r.active;
		idInput = String(r.id);
	}

	async function load() {
		reminder = await readServiceActivity(app.device);
		if (reminder.status === 'ok') hydrate(reminder.value);
		activation = await readActivation(app.device);
		clockRaw = await app.device.readHmiInfo(0x08);
	}

	onMount(load);

	const dueDate = $derived(dueInput ? new Date(`${dueInput}T12:00:00Z`) : null);
	const overdue = $derived(active && dueDate != null && dueDate.getTime() < Date.now());

	async function saveReminder(next: { active: boolean }) {
		const id = Number(idInput);
		if (!Number.isInteger(id) || id < 0) return snackbar('Service ID must be a whole number');
		const seconds = dueDate ? Math.floor(dueDate.getTime() / 1000) : 0;
		const value: ServiceActivity = {
			dueDate: unit === 'days' ? Math.floor(seconds / DAY) : seconds,
			active: next.active,
			id
		};
		await app.task('Service reminder', async () => {
			const res = await writeServiceActivity(app.device, value);
			if (!res.ok) throw new Error(errorMessage(res.error));
			app.log('success', `Service reminder ${value.active ? `set for ${dueInput}` : 'cleared'}`);
			snackbar(value.active ? 'Service reminder saved' : 'Service reminder cleared');
			reminder = await readServiceActivity(app.device);
			if (reminder.status === 'ok') hydrate(reminder.value);
		});
	}

	const tzOffset = $derived.by(() => {
		const mins = -new Date().getTimezoneOffset();
		const sign = mins >= 0 ? '+' : '−';
		return `UTC${sign}${String(Math.floor(Math.abs(mins) / 60)).padStart(2, '0')}:${String(Math.abs(mins) % 60).padStart(2, '0')}`;
	});

	async function syncClock() {
		const usb = app.bike?.usbProtocolVer ?? 0;
		await app.task('Clock sync', async () => {
			const ts = await writeTimestamp(app.device);
			if (!ts.ok) throw new Error(`Time: ${errorMessage(ts.error)}`);
			const tz = await writeTimezone(app.device, usb);
			if (!tz.ok) app.log('warn', `Timezone not set: ${errorMessage(tz.error)}`);
			app.log('success', `Display clock set to ${new Date().toLocaleString()} (${tzOffset}, payload ${timezonePayload(usb).join(',')})`);
			snackbar(tz.ok ? 'Display clock synced' : 'Time set — timezone not supported');
			clockRaw = await app.device.readHmiInfo(0x08);
		});
	}

	async function setActivation(on: boolean) {
		const ok = await confirmAction({
			title: on ? 'Mark the bike as activated?' : 'Mark the bike as not activated?',
			message:
				'Specialized bikes are “activated” when a dealer registers them at handover. This writes the flag directly on the display. Exactly what it unlocks varies by model, and the official app may re-check it against Specialized’s servers.',
			confirmText: on ? 'Activate' : 'Deactivate',
			force: true
		});
		if (!ok) return;
		await app.task('Activation', async () => {
			const res = await writeActivation(app.device, on);
			if (!res.ok) throw new Error(errorMessage(res.error));
			activation = await readActivation(app.device);
			app.log('success', `Activation flag set to ${on}`);
		});
	}
</script>

<section class="panel">
	<div class="panel-head">
		<h2>Service reminder</h2>
		{#if reminder?.status === 'ok'}
			<span class="badge" class:warn={overdue} class:accent={active && !overdue}>
				{active ? (overdue ? 'Overdue' : 'Active') : 'Off'}
			</span>
		{/if}
	</div>
	<p>
		The display can nag you when a dealer service is due. Set your own date after servicing the
		bike yourself, or clear the reminder.
	</p>

	{#if !reminder}
		<p class="unsupported">Reading…</p>
	{:else if reminder.status !== 'ok'}
		<p class="unsupported">This display doesn’t support service reminders.</p>
	{:else}
		<div class="form">
			<TextFieldOutlined label="Next service due" type="date" bind:value={dueInput} />
			<TextFieldOutlined label="Service ID" bind:value={idInput} inputmode="numeric" />
			<label class="switch-row">
				<Switch bind:checked={active} />
				Reminder on
			</label>
		</div>
		<div class="panel-actions">
			<Button variant="outlined" iconType="left" onclick={() => saveReminder({ active: false })} disabled={app.busy || !reminder.value.active}>
				<Icon icon={iconCheck} />
				Mark as serviced
			</Button>
			<span class="spacer"></span>
			<Button variant="filled" iconType="left" onclick={() => saveReminder({ active })} disabled={app.busy || (active && !dueDate)}>
				<Icon icon={iconSave} />
				Save
			</Button>
		</div>
		{#if settings.showRaw}
			<p class="mono muted small">Stored: due {reminder.value.dueDate} ({unit}), active {reminder.value.active}, id {reminder.value.id}</p>
		{/if}
	{/if}
</section>

<section class="panel">
	<div class="panel-head">
		<h2>Display clock</h2>
		<Button variant="tonal" iconType="left" onclick={syncClock} disabled={app.busy}>
			<Icon icon={iconSchedule} />
			Sync to this computer
		</Button>
	</div>
	<p>
		Ride logs and error history are timestamped by the display. If its clock is wrong (for example
		after the display battery ran flat), sync it.
	</p>
	<div class="kv">
		<div><span class="k">This computer</span><span class="v">{new Date().toLocaleString()}</span></div>
		<div><span class="k">Timezone</span><span class="v">{tzOffset}</span></div>
		{#if clockRaw}<div><span class="k">Display clock (raw)</span><span class="v mono">{hexString(clockRaw)}</span></div>{/if}
	</div>
</section>

{#if settings.expertMode}
	<section class="panel expert">
		<div class="panel-head">
			<h2>Activation</h2>
			<span class="badge warn">Expert</span>
		</div>
		<p>
			Whether the display considers the bike “activated” (registered by a dealer at sale).
		</p>
		{#if activation?.status === 'ok'}
			{@const isOn = activation.value}
			<div class="panel-actions center">
				<span class="badge" class:ok={isOn}>{isOn ? 'Activated' : 'Not activated'}</span>
				<span class="spacer"></span>
				<Button variant="outlined" onclick={() => setActivation(!isOn)} disabled={app.busy}>
					{isOn ? 'Mark not activated' : 'Mark activated'}
				</Button>
			</div>
			<div class="callout warn">
				<Icon icon={iconWarning} size={20} />
				<p>The effects of this flag aren’t fully understood. Note the current state before changing it.</p>
			</div>
		{:else}
			<p class="unsupported">{activation ? 'Not available.' : 'Reading…'}</p>
		{/if}
	</section>
{/if}

<style>
	.form {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0.75rem;
		align-items: center;
	}

	.switch-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		@apply --m3-body-large;
		cursor: pointer;
	}

	.spacer {
		flex: 1;
	}

	.center {
		align-items: center;
	}

	.small {
		@apply --m3-body-small;
		margin: 0;
	}

	.expert {
		outline: 1px solid color-mix(in oklab, var(--warn) 40%, transparent);
	}
</style>
