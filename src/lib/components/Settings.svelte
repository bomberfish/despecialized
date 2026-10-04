<script lang="ts">
	import { Button, ConnectedButtons, Icon, ListItem, SelectOutlined, Switch, snackbar } from 'm3-svelte';
	import iconDark from '@ktibow/iconset-material-symbols/dark-mode-outline';
	import iconLight from '@ktibow/iconset-material-symbols/light-mode-outline';
	import iconAuto from '@ktibow/iconset-material-symbols/brightness-auto-outline';
	import iconContrast from '@ktibow/iconset-material-symbols/contrast';
	import iconPalette from '@ktibow/iconset-material-symbols/palette-outline';
	import iconColorize from '@ktibow/iconset-material-symbols/colorize';
	import iconCheck from '@ktibow/iconset-material-symbols/check';
	import iconUsb from '@ktibow/iconset-material-symbols/usb';
	import iconUsbOff from '@ktibow/iconset-material-symbols/usb-off';
	import iconSync from '@ktibow/iconset-material-symbols/sync';
	import iconDownload from '@ktibow/iconset-material-symbols/download';
	import iconTimer from '@ktibow/iconset-material-symbols/timer-outline';
	import iconSpeed from '@ktibow/iconset-material-symbols/speed-outline';
	import iconShield from '@ktibow/iconset-material-symbols/warning-outline';
	import iconCode from '@ktibow/iconset-material-symbols/data-object';
	import iconLog from '@ktibow/iconset-material-symbols/receipt-long-outline';
	import iconBlack from '@ktibow/iconset-material-symbols/nightlight-outline';
	import iconBolt from '@ktibow/iconset-material-symbols/bolt-outline';
	import iconDelete from '@ktibow/iconset-material-symbols/delete-outline';
	import iconRestore from '@ktibow/iconset-material-symbols/restart-alt';
	import iconInfo from '@ktibow/iconset-material-symbols/info-outline';
	import iconGavel from '@ktibow/iconset-material-symbols/gavel';
	import iconExpert from '@ktibow/iconset-material-symbols/construction';
	import iconChecklist from '@ktibow/iconset-material-symbols/checklist';
	import { TESTED_BIKE } from '#lib/compatibility.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { app } from '#lib/state.svelte.js';
	import { settings, resetSettings, type SchemeVariant } from '#lib/settings.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { ACCENT_PRESETS, VARIANT_LABELS } from '#lib/theme.js';
	import { isWebHidSupported } from '#lib/dayton.js';

	const themeModes = [
		{ value: 'system', label: 'System', icon: iconAuto },
		{ value: 'light', label: 'Light', icon: iconLight },
		{ value: 'dark', label: 'Dark', icon: iconDark }
	] as const;

	const contrastLevels = [
		{ value: 0, label: 'Standard' },
		{ value: 0.5, label: 'Medium' },
		{ value: 1, label: 'High' }
	];

	const isPreset = $derived(
		ACCENT_PRESETS.some((p) => p.hex.toLowerCase() === settings.seedColor.toLowerCase())
	);

	// SelectOutlined binds strings, so mirror the numeric settings through these.
	let variant = $state<string>(settings.variant);
	let timeout = $state(String(settings.responseTimeoutMs));
	let maxLogs = $state(String(settings.maxLogEntries));
	$effect(() => {
		settings.variant = variant as SchemeVariant;
	});
	$effect(() => {
		settings.responseTimeoutMs = Number(timeout);
	});
	$effect(() => {
		settings.maxLogEntries = Number(maxLogs);
	});

	async function forget() {
		const ok = await confirmAction({
			title: 'Forget this device?',
			message:
				"The browser will lose permission to access it. You'll need to pick it again the next time you connect.",
			confirmText: 'Forget',
			force: true
		});
		if (ok) await app.forget();
	}

	let expertPending = $state(false);

	async function toggleExpert(input: HTMLInputElement) {
		if (!input.checked) {
			settings.expertMode = false;
			return;
		}
		input.checked = false;
		expertPending = true;
		const ok = await confirmAction({
			title: 'Turn on expert mode?',
			message:
				"Expert tools write low-level values to the motor and display that Specialized normally keeps for dealers. A wrong value can disable assist or need a dealer to fix. Only use them if you know what you're changing, and note current values first.",
			confirmText: 'Turn on',
			force: true
		});
		expertPending = false;
		settings.expertMode = ok;
	}

	async function reset() {
		const ok = await confirmAction({
			title: 'Reset all settings?',
			message: 'Appearance, units and connection preferences go back to their defaults.',
			confirmText: 'Reset',
			force: true
		});
		if (!ok) return;
		resetSettings();
		variant = settings.variant;
		timeout = String(settings.responseTimeoutMs);
		maxLogs = String(settings.maxLogEntries);
		snackbar('Settings reset');
	}
</script>

<div class="page settings">
	<!-- Units -->
	<h2 class="section-title">Units</h2>
	<section class="group">
		<div class="block row">
			<div class="block-head">
				<Icon icon={iconSpeed} />
				<span>Speed</span>
			</div>
			<ConnectedButtons>
				<Button variant="filled" label>
					<input type="radio" name="unit" value="kmh" bind:group={settings.speedUnit} />
					km/h
				</Button>
				<Button variant="filled" label>
					<input type="radio" name="unit" value="mph" bind:group={settings.speedUnit} />
					mph
				</Button>
			</ConnectedButtons>
		</div>
	</section>

	<!-- Connection -->
	<h2 class="section-title">Connection</h2>
	<section class="group">
		<div class="device">
			<div class="device-icon" class:online={app.connected}>
				<Icon icon={app.connected ? iconUsb : iconUsbOff} size={28} />
			</div>
			<div class="device-text">
				<span class="device-name">
					{app.connected ? app.deviceInfo?.productName || 'TCDW2' : 'Not connected'}
				</span>
				<span class="muted">
					{#if !isWebHidSupported()}
						WebHID isn't supported in this browser
					{:else if app.connected}
						{app.bike?.bikeSerial ? `Bike ${app.bike.bikeSerial}` : 'Connected over USB'}
						{#if app.deviceInfo?.serialNumber}· {app.deviceInfo.serialNumber}{/if}
					{:else}
						Plug in the display over USB-C
					{/if}
				</span>
			</div>
			<div class="device-actions">
				{#if app.connected}
					<Button variant="outlined" onclick={() => app.disconnect()}>Disconnect</Button>
				{:else}
					<Button
						variant="filled"
						onclick={() => app.connect()}
						disabled={app.connecting || !isWebHidSupported()}
					>
						Connect
					</Button>
				{/if}
			</div>
		</div>

		<ListItem
			label
			headline="Reconnect automatically"
			supporting="Reopen a previously paired device on launch and when it's plugged in"
		>
			{#snippet leading()}<Icon icon={iconSync} />{/snippet}
			{#snippet trailing()}<Switch bind:checked={settings.autoReconnect} />{/snippet}
		</ListItem>

		<ListItem label headline="Read on connect" supporting="Load the bike's configuration right away">
			{#snippet leading()}<Icon icon={iconDownload} />{/snippet}
			{#snippet trailing()}<Switch bind:checked={settings.autoRead} />{/snippet}
		</ListItem>

		<ListItem headline="Response timeout" supporting="How long to wait for each reply">
			{#snippet leading()}<Icon icon={iconTimer} />{/snippet}
			{#snippet trailing()}
				<SelectOutlined
					label="Timeout"
					bind:value={timeout}
					options={[1000, 2000, 3000, 5000].map((ms) => ({
						value: String(ms),
						text: `${ms / 1000} s`
					}))}
				/>
			{/snippet}
		</ListItem>

		<ListItem
			headline="Forget device"
			supporting="Revoke this browser's permission to the display"
			onclick={forget}
		>
			{#snippet leading()}<Icon icon={iconDelete} />{/snippet}
		</ListItem>
	</section>

	<!-- Appearance -->
	<h2 class="section-title">Appearance</h2>
	<section class="group">
		<div class="block">
			<div class="block-head">
				<Icon icon={iconDark} />
				<span>Theme</span>
			</div>
			<ConnectedButtons>
				{#each themeModes as mode (mode.value)}
					<Button variant="filled" iconType="left" label>
						<input type="radio" name="theme" value={mode.value} bind:group={settings.themeMode} />
						<Icon icon={mode.icon} />
						{mode.label}
					</Button>
				{/each}
			</ConnectedButtons>
		</div>

		<div class="block">
			<div class="block-head">
				<Icon icon={iconPalette} />
				<span>Accent color</span>
			</div>
			<div class="swatches" role="radiogroup" aria-label="Accent color">
				{#each ACCENT_PRESETS as preset (preset.hex)}
					{@const selected = preset.hex.toLowerCase() === settings.seedColor.toLowerCase()}
					<button
						class="swatch"
						class:selected
						style:--swatch={preset.hex}
						role="radio"
						aria-checked={selected}
						aria-label={preset.name}
						title={preset.name}
						onclick={() => (settings.seedColor = preset.hex)}
					>
						{#if selected}<Icon icon={iconCheck} size={20} />{/if}
					</button>
				{/each}
				<label
					class="swatch custom"
					class:selected={!isPreset}
					style:--swatch={isPreset ? undefined : settings.seedColor}
					title="Custom color"
				>
					<input type="color" bind:value={settings.seedColor} aria-label="Custom accent color" />
					<Icon icon={isPreset ? iconColorize : iconCheck} size={20} />
				</label>
			</div>
			<span class="hint mono">{settings.seedColor.toUpperCase()}</span>
		</div>

		<ListItem
			headline="Color style"
			supporting="How Material derives the palette from your accent"
		>
			{#snippet leading()}<Icon icon={iconPalette} />{/snippet}
			{#snippet trailing()}
				<SelectOutlined
					label="Style"
					bind:value={variant}
					options={Object.entries(VARIANT_LABELS).map(([value, text]) => ({ value, text }))}
				/>
			{/snippet}
		</ListItem>

		<ListItem
			label
			headline="Vivid accent"
			supporting="Use the saturated accent instead of Material's softer tones"
		>
			{#snippet leading()}<Icon icon={iconBolt} />{/snippet}
			{#snippet trailing()}<Switch bind:checked={settings.vividAccent} />{/snippet}
		</ListItem>

		<ListItem
			label
			headline="Pure black"
			supporting="Near-black surfaces in dark theme"
		>
			{#snippet leading()}<Icon icon={iconBlack} />{/snippet}
			{#snippet trailing()}<Switch bind:checked={settings.pureBlack} disabled={settings.themeMode === 'light'} />{/snippet}
		</ListItem>

		<div class="block">
			<div class="block-head">
				<Icon icon={iconContrast} />
				<span>Contrast</span>
			</div>
			<ConnectedButtons>
				{#each contrastLevels as level (level.value)}
					<Button variant="filled" label>
						<input
							type="radio"
							name="contrast"
							value={level.value}
							bind:group={settings.contrast}
						/>
						{level.label}
					</Button>
				{/each}
			</ConnectedButtons>
		</div>
	</section>

	<!-- Safety & data -->
	<h2 class="section-title">Safety &amp; data</h2>
	<section class="group">
		<ListItem
			label
			headline="Confirm before writing"
			supporting="Ask before anything is written to the bike"
		>
			{#snippet leading()}<Icon icon={iconShield} />{/snippet}
			{#snippet trailing()}<Switch bind:checked={settings.confirmWrites} />{/snippet}
		</ListItem>

		<ListItem
			label
			headline="Expert mode"
			supporting="Show risky service tools: raw command console, motor CRC & gear ratio, limp mode, activation"
		>
			{#snippet leading()}<Icon icon={iconExpert} />{/snippet}
			{#snippet trailing()}
				{#key settings.expertMode}
					<Switch
						checked={settings.expertMode}
						disabled={expertPending}
						onchange={(e) => toggleExpert(e.currentTarget)}
					/>
				{/key}
			{/snippet}
		</ListItem>

		<ListItem label headline="Show raw bytes" supporting="Hex columns in the Data tables">
			{#snippet leading()}<Icon icon={iconCode} />{/snippet}
			{#snippet trailing()}<Switch bind:checked={settings.showRaw} />{/snippet}
		</ListItem>

		<ListItem headline="Log history" supporting="Entries kept in the activity log">
			{#snippet leading()}<Icon icon={iconLog} />{/snippet}
			{#snippet trailing()}
				<SelectOutlined
					label="Keep"
					bind:value={maxLogs}
					options={[100, 500, 1000, 5000].map((n) => ({ value: String(n), text: String(n) }))}
				/>
			{/snippet}
		</ListItem>
	</section>

	<!-- About -->
	<h2 class="section-title">About</h2>
	<section class="group">
		<ListItem
			headline="Despecialized"
			supporting="Unofficial tool for Specialized Turbo TCDW2 displays over WebHID. Not affiliated with or endorsed by Specialized. Provided as-is, without warranty — use at your own risk."
			lines={3}
		>
			{#snippet leading()}<Icon icon={iconInfo} />{/snippet}
		</ListItem>
		<ListItem
			headline="Compatible bikes"
			supporting="Tested on a {TESTED_BIKE} — see which other models should work"
			href={resolve('/compatibility')}
		>
			{#snippet leading()}<Icon icon={iconChecklist} />{/snippet}
		</ListItem>
		<ListItem
			headline="Speed unlock disclaimer"
			supporting={settings.unlockDisclaimerAccepted ? 'Accepted · tap to read again' : 'Not yet accepted'}
			onclick={() => {
				settings.unlockDisclaimerAccepted = false;
				if (app.connected) goto(resolve('/unlock'));
				else snackbar("You'll see the disclaimer next time you open Unlock");
			}}
		>
			{#snippet leading()}<Icon icon={iconGavel} />{/snippet}
		</ListItem>
		<ListItem headline="Reset settings" supporting="Restore all preferences to defaults" onclick={reset}>
			{#snippet leading()}<Icon icon={iconRestore} />{/snippet}
		</ListItem>
	</section>
</div>

<style>
	.settings {
		max-width: 44rem;
		gap: 0.5rem;
	}

	.group {
		display: flex;
		flex-direction: column;
		gap: 2px;
		border-radius: var(--m3-shape-extra-large);
		overflow: hidden;
		margin-bottom: 0.75rem;

		> .block,
		> .device,
		> :global(li > .m3-container) {
			background: var(--m3c-surface-container-low);
		}

		/* Let rows grow when supporting text wraps on narrow screens. */
		:global(.m3-container.lines-2),
		:global(.m3-container.lines-3) {
			height: auto;
			min-height: 4.5rem;
		}
	}

	.block {
		/* Unselected segmented buttons use this; lift it off the row background. */
		--m3c-surface-container: var(--m3c-surface-container-highest);
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
		padding: 1rem 1.5rem 1.25rem 1rem;

		&.row {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
			padding-block: 1rem;
		}
	}

	.block-head {
		display: flex;
		align-items: center;
		gap: 1rem;
		@apply --m3-body-large;

		> :global(svg) {
			width: 1.5rem;
			height: 1.5rem;
			color: var(--m3c-on-surface-variant);
		}
	}

	.block > :global(.m3-container) {
		margin-left: 2.5rem;
	}

	.block.row > :global(.m3-container) {
		margin-left: 0;
	}

	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 0.625rem;
		margin-left: 2.5rem;
	}

	.swatch {
		position: relative;
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		border: none;
		border-radius: var(--m3-shape-full);
		background: var(--swatch);
		color: white;
		cursor: pointer;
		transition:
			border-radius var(--m3-easing-fast-spatial),
			transform var(--m3-easing-fast-spatial);

		&:hover {
			transform: scale(1.06);
		}

		&.selected {
			border-radius: var(--m3-shape-medium);
			outline: 2px solid var(--m3c-on-surface);
			outline-offset: 3px;
		}

		> :global(svg) {
			filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.5));
		}
	}

	.swatch.custom {
		background: var(
			--swatch,
			conic-gradient(from 0deg, #f44336, #ffeb3b, #4caf50, #00bcd4, #3f51b5, #e91e63, #f44336)
		);
		overflow: hidden;

		input {
			position: absolute;
			inset: 0;
			opacity: 0;
			cursor: pointer;
		}
	}

	.hint {
		margin-left: 2.5rem;
		color: var(--m3c-on-surface-variant);
	}

	@media (width < 30rem) {
		.block > :global(.m3-container),
		.swatches,
		.hint {
			margin-left: 0;
		}
	}

	.device {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 1.25rem 1.5rem 1.25rem 1rem;
		flex-wrap: wrap;
	}

	.device-icon {
		display: grid;
		place-items: center;
		width: 3.5rem;
		height: 3.5rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container-highest);
		color: var(--m3c-on-surface-variant);

		&.online {
			background: var(--m3c-primary);
			color: var(--m3c-on-primary);
		}
	}

	.device-text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 10rem;
		@apply --m3-body-medium;
	}

	.device-name {
		@apply --m3-title-medium;
	}
</style>
