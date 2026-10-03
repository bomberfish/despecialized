<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Button,
		Icon,
		LoadingIndicator,
		NavCMLX,
		NavCMLXItem,
		Snackbar
	} from 'm3-svelte';
	import iconUsb from '@ktibow/iconset-material-symbols/usb';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconBike from '@ktibow/iconset-material-symbols/electric-bike';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { applyTheme } from '#lib/theme.js';
	import { NAV, destinationFor } from '#lib/nav.js';
	import ConfirmHost from '#lib/components/ConfirmHost.svelte';

	let { children } = $props();

	const prefersDark = new MediaQuery('prefers-color-scheme: dark', true);
	const isDark = $derived(
		settings.themeMode === 'system' ? prefersDark.current : settings.themeMode === 'dark'
	);

	// Runs before the DOM is first painted, then whenever settings change.
	$effect.pre(() => applyTheme($state.snapshot(settings), isDark));

	onMount(() => {
		app.init();
	});

	const current = $derived(destinationFor(page.route.id));
	const title = $derived(page.error ? 'Not found' : (current?.label ?? ''));
	const needsDevice = $derived(!!current?.requiresDevice);
	// Device routes wait for the startup reconnect before deciding anything.
	const waiting = $derived(needsDevice && !app.connected && (!app.ready || app.connecting));

	// Device-only routes bounce back to the overview when there's no device — on direct visits,
	// back/forward navigation, and when the device disconnects. replaceState keeps the dead
	// route out of history so Back doesn't land on it again.
	$effect(() => {
		if (needsDevice && app.ready && !app.connected && !app.connecting) {
			goto(resolve('/'), { replaceState: true });
		}
	});
</script>

<svelte:head>
	<title>{title && title !== 'Overview' ? `${title} · Despecialized` : 'Despecialized'}</title>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		rel="stylesheet"
		href="https://fonts.googleapis.com/css2?family=Google+Sans+Code:wght@300..800&family=Google+Sans+Flex:opsz,slnt,wdth,wght,GRAD,ROND@6..144,-10..0,25..151,1..1000,0..100,0..100&display=swap"
	/>
</svelte:head>

{#snippet navItems(variant: 'compact' | 'large')}
	{#each NAV as dest (dest.path)}
		{@const selected = current?.path === dest.path}
		{@const locked = dest.requiresDevice && !app.connected}
		{#if locked}
			<NavCMLXItem
				{variant}
				icon={dest.icon}
				text={dest.label}
				selected={false}
				disabled
				data-locked="true"
				title="Connect a device to open {dest.label}"
			/>
		{:else}
			<NavCMLXItem
				{variant}
				icon={selected ? dest.iconActive : dest.icon}
				text={dest.label}
				{selected}
				href={resolve(dest.path)}
				aria-current={selected ? 'page' : undefined}
			/>
		{/if}
	{/each}
{/snippet}

<div class="shell">
	<aside class="rail">
		<a class="brand" href={resolve('/')} title="Despecialized" aria-label="Overview">
			<Icon icon={iconBike} size={28} />
		</a>
		<NavCMLX variant="large">
			{@render navItems('large')}
		</NavCMLX>
	</aside>

	<div class="main">
		<header class="top-bar">
			<a class="brand-inline" href={resolve('/')} aria-label="Overview">
				<Icon icon={iconBike} size={24} />
			</a>
			<div class="titles">
				<span class="app-name">Despecialized</span>
				<h1>{title}</h1>
			</div>

			<div class="top-actions">
				{#if app.connecting}
					<LoadingIndicator size={36} center={false} aria-label="Connecting" />
				{:else if app.connected}
					<Button
						variant="text"
						iconType="full"
						onclick={() => app.readAll()}
						disabled={app.busy}
						title="Read device"
						aria-label="Read device"
					>
						<Icon icon={iconRefresh} />
					</Button>
					<a class="status-pill" href={resolve('/settings')} title="Connection settings">
						<span class="dot"></span>
						<span class="status-text">{app.deviceInfo?.productName || 'TCDW2'}</span>
					</a>
				{:else}
					<Button variant="filled" iconType="left" onclick={() => app.connect()}>
						<Icon icon={iconUsb} />
						Connect
					</Button>
				{/if}
			</div>

			<div class="progress" class:visible={app.busy}>
				<div
					class="bar"
					class:indeterminate={app.readProgress === null}
					style:width={app.readProgress === null ? undefined : `${app.readProgress * 100}%`}
					role="progressbar"
					aria-label="Communicating with device"
				></div>
			</div>
		</header>

		<main>
			{#if waiting}
				<div class="waiting">
					<LoadingIndicator size={56} aria-label="Looking for your bike" />
					<span class="muted">Looking for your bike…</span>
				</div>
			{:else}
				<!-- Animate between destinations, not between sub-pages like /data/display → /data/motor. -->
				{#key current?.path}
					<div class="view">
						{@render children()}
					</div>
				{/key}
			{/if}
		</main>
	</div>

	<div class="bottom-nav">
		<NavCMLX variant="compact">
			{@render navItems('compact')}
		</NavCMLX>
	</div>
</div>

<Snackbar />
<ConfirmHost />

<style>
	.shell {
		display: grid;
		grid-template-columns: auto 1fr;
		grid-template-rows: 1fr auto;
		grid-template-areas:
			'rail main'
			'rail bottom';
		min-height: 100dvh;
		background: var(--m3c-surface);
	}

	.rail {
		grid-area: rail;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5rem;
		padding-top: 1rem;
		background: var(--m3c-surface);
		position: sticky;
		top: 0;
		height: 100dvh;
	}

	.brand,
	.brand-inline {
		display: grid;
		place-items: center;
		color: var(--m3c-on-primary);
		background: var(--m3c-primary);
		border-radius: var(--m3-shape-large);
	}

	.brand {
		width: 3.5rem;
		height: 3.5rem;
		margin-top: 0.25rem;
	}

	.brand-inline {
		display: none;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: var(--m3-shape-medium);
		flex-shrink: 0;
	}

	.main {
		grid-area: main;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.top-bar {
		position: sticky;
		top: 0;
		z-index: 4;
		background: var(--m3c-surface);
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 4rem;
		padding: 0.5rem 1.5rem;
		padding-top: max(0.5rem, env(safe-area-inset-top));
	}

	.titles {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}

	.app-name {
		@apply --m3-label-medium;
		color: var(--m3c-primary);
		letter-spacing: 0.04em;
	}

	h1 {
		@apply --m3-headline-small;
		margin: 0;
		color: var(--m3c-on-surface);
	}

	.top-actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.status-pill {
		@apply --m3-label-large;
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		height: 2.5rem;
		padding-inline: 0.875rem 1rem;
		border: none;
		border-radius: var(--m3-shape-full);
		background: var(--m3c-surface-container-high);
		color: var(--m3c-on-surface);
		cursor: pointer;
		text-decoration: none;
		transition: background-color var(--m3-easing-fast);

		&:hover {
			background: var(--m3c-surface-container-highest);
		}
	}

	.dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--ok);
		box-shadow: 0 0 0 0.25rem color-mix(in oklab, var(--ok) 25%, transparent);
	}

	.progress {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		opacity: 0;
		transition: opacity var(--m3-easing);
		pointer-events: none;
		overflow: hidden;

		&.visible {
			opacity: 1;
		}
	}

	:global(html) {
		scrollbar-color: var(--m3c-outline-variant) transparent;
	}

	:global([data-locked='true']) {
		opacity: 0.38;
		cursor: not-allowed !important;
	}

	.bar {
		height: 3px;
		border-radius: var(--m3-shape-full);
		background: var(--m3c-primary);
		box-shadow: 0 0 12px var(--m3c-primary);
		transition: width 200ms linear;

		&.indeterminate {
			width: 30%;
			animation: slide 1.2s var(--m3-timing-function-standard, ease-in-out) infinite;
		}
	}

	@keyframes slide {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(340%);
		}
	}

	main {
		flex: 1;
		padding: 0.5rem 1.5rem 2rem;
	}

	.view {
		animation: enter 300ms var(--m3-timing-function-emphasized-decel, ease-out);
	}

	@keyframes enter {
		from {
			opacity: 0;
			transform: translateY(0.75rem);
		}
	}

	.waiting {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		padding-top: 6rem;
	}

	.bottom-nav {
		grid-area: bottom;
		display: none;
		position: sticky;
		bottom: 0;
		z-index: 4;
		padding-bottom: env(safe-area-inset-bottom);
		background: var(--m3c-surface-container);
	}

	@media (width < 52.5rem) {
		:global(:root) {
			/* Keep snackbars above the bottom navigation bar. */
			--m3v-bottom-offset: calc(4.5rem + env(safe-area-inset-bottom));
		}

		.shell {
			grid-template-columns: 1fr;
			grid-template-areas:
				'main'
				'bottom';
		}

		.rail {
			display: none;
		}

		.bottom-nav {
			display: block;
		}

		.brand-inline {
			display: grid;
		}

		.app-name {
			display: none;
		}

		.top-bar {
			padding-inline: 1rem;
		}

		h1 {
			@apply --m3-title-large;
		}

		main {
			padding: 0.25rem 1rem 1.5rem;
		}
	}

	@media (width < 30rem) {
		.status-text {
			display: none;
		}

		.status-pill {
			padding-inline: 0.875rem;
		}
	}
</style>
