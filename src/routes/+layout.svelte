<script lang="ts">
	import '../app.css';
	import { app } from '#lib/state.svelte';
	import { Button, LinearProgress } from 'm3-svelte';

	let { children } = $props();

	const tabs = [
		{ id: 'dashboard', label: 'Dashboard', icon: 'speed' },
		{ id: 'hmi', label: 'HMI Info', icon: 'info' },
		{ id: 'motor', label: 'Motor', icon: 'settings' },
		{ id: 'drive', label: 'Drive Params', icon: 'tune' },
		{ id: 'unlock', label: 'Speed Unlock', icon: 'lock_open' },
		{ id: 'log', label: 'Log', icon: 'terminal' }
	];
</script>

<svelte:head>
	<title>Despecialized</title>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		rel="stylesheet"
		href="https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wdth,wght,GRAD,ROND@6..144,25..151,1..1000,0..100,0..100&display=swap"
	/>
	<link
		rel="stylesheet"
		href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
	/>
</svelte:head>

<div class="app-shell">
	<nav class="sidebar">
		<div class="sidebar-header">
			<span class="app-title">Despecialized</span>
			<span class="app-subtitle">TCDW2 WebHID</span>
		</div>

		<div class="nav-items">
			{#each tabs as tab}
				<button
					class="nav-item"
					class:active={app.currentTab === tab.id}
					onclick={() => (app.currentTab = tab.id)}
				>
					<span class="material-symbols-outlined">{tab.icon}</span>
					<span class="nav-label">{tab.label}</span>
				</button>
			{/each}
		</div>

		<div class="sidebar-footer">
			{#if app.connected}
				<Button variant="outlined" onclick={() => app.disconnect()}>Disconnect</Button>
			{:else}
				<Button variant="filled" onclick={() => app.connect()}>Connect</Button>
			{/if}
			<div class="connection-status" class:online={app.connected}>
				<span class="status-dot"></span>
				{app.connected ? 'Connected' : 'Disconnected'}
			</div>
		</div>
	</nav>

	<main class="content">
		{#if app.busy}
			<div class="progress-bar">
				<LinearProgress />
			</div>
		{/if}
		{@render children()}
	</main>
</div>

<style>
	.app-shell {
		display: flex;
		min-height: 100dvh;
	}

	.sidebar {
		width: 240px;
		flex-shrink: 0;
		background: var(--m3c-surface-container);
		display: flex;
		flex-direction: column;
		border-right: 1px solid var(--m3c-outline-variant);
	}

	.sidebar-header {
		padding: 1.5rem 1rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.app-title {
		@apply --m3-title-large;
		color: var(--m3c-primary);
		font-weight: 700;
	}

	.app-subtitle {
		@apply --m3-label-small;
		color: var(--m3c-on-surface-variant);
	}

	.nav-items {
		flex: 1;
		padding: 0.5rem;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.nav-item {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border: none;
		background: transparent;
		color: var(--m3c-on-surface-variant);
		cursor: pointer;
		border-radius: 1.75rem;
		transition: background-color 0.2s;
		@apply --m3-label-large;
	}

	.nav-item:hover {
		background: var(--m3c-surface-container-highest);
	}

	.nav-item.active {
		background: var(--m3c-secondary-container);
		color: var(--m3c-on-secondary-container);
	}

	.nav-item .material-symbols-outlined {
		font-size: 24px;
	}

	.sidebar-footer {
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		border-top: 1px solid var(--m3c-outline-variant);
	}

	.connection-status {
		@apply --m3-label-small;
		color: var(--m3c-on-surface-variant);
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.status-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--m3c-error);
	}

	.connection-status.online .status-dot {
		background: #4caf50;
	}

	.content {
		flex: 1;
		padding: 1.5rem 2rem;
		overflow-y: auto;
		position: relative;
	}

	.progress-bar {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		z-index: 10;
	}

	@media (max-width: 768px) {
		.app-shell {
			flex-direction: column;
		}

		.sidebar {
			width: 100%;
			border-right: none;
			border-bottom: 1px solid var(--m3c-outline-variant);
		}

		.nav-items {
			flex-direction: row;
			overflow-x: auto;
			padding: 0.25rem 0.5rem;
		}

		.nav-label {
			display: none;
		}

		.nav-item {
			padding: 0.5rem 0.75rem;
			flex-shrink: 0;
		}

		.sidebar-header {
			flex-direction: row;
			align-items: baseline;
			gap: 0.5rem;
		}

		.sidebar-footer {
			display: none;
		}

		.content {
			padding: 1rem;
		}
	}
</style>
