<script lang="ts">
	import { app } from '#lib/state.svelte';
	import { Button, Card } from 'm3-svelte';
	import { tick } from 'svelte';

	let logContainer: HTMLDivElement;

	function formatTime(d: Date): string {
		return d.toLocaleTimeString('en-US', { hour12: false, fractionalSecondDigits: 1 });
	}

	$effect(() => {
		if (app.logs.length && logContainer) {
			tick().then(() => {
				logContainer.scrollTop = logContainer.scrollHeight;
			});
		}
	});
</script>

<div class="page">
	<div class="page-header">
		<h1 class="page-title">Command Log</h1>
		<Button variant="text" onclick={() => app.logs.splice(0)}>Clear</Button>
	</div>

	<Card variant="filled">
		<div class="log-scroll" bind:this={logContainer}>
			{#if app.logs.length === 0}
				<div class="empty">No log entries yet.</div>
			{:else}
				{#each app.logs as entry}
					<div class="log-entry {entry.level}">
						<span class="log-time">{formatTime(entry.timestamp)}</span>
						<span class="log-level">{entry.level.toUpperCase()}</span>
						<span class="log-msg">{entry.message}</span>
					</div>
				{/each}
			{/if}
		</div>
	</Card>
</div>

<style>
	.page {
		max-width: 960px;
	}

	.page-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 1.5rem;
	}

	.page-title {
		@apply --m3-headline-medium;
		color: var(--m3c-on-surface);
		margin: 0;
	}

	.log-scroll {
		max-height: 70vh;
		overflow-y: auto;
		padding: 0.5rem;
	}

	.empty {
		padding: 2rem;
		text-align: center;
		@apply --m3-body-large;
		color: var(--m3c-on-surface-variant);
	}

	.log-entry {
		display: flex;
		gap: 0.75rem;
		padding: 0.375rem 0.75rem;
		font-family: 'JetBrains Mono', 'SF Mono', 'Fira Code', monospace;
		font-size: 0.8125rem;
		line-height: 1.5;
		border-radius: 0.25rem;
	}

	.log-entry:hover {
		background: var(--m3c-surface-container-highest);
	}

	.log-time {
		color: var(--m3c-on-surface-variant);
		flex-shrink: 0;
	}

	.log-level {
		width: 56px;
		flex-shrink: 0;
		font-weight: 600;
	}

	.log-msg {
		color: var(--m3c-on-surface);
		word-break: break-word;
	}

	.log-entry.info .log-level {
		color: var(--m3c-on-surface-variant);
	}

	.log-entry.success .log-level {
		color: #4caf50;
	}

	.log-entry.error .log-level {
		color: var(--m3c-error);
	}

	.log-entry.warn .log-level {
		color: #ff9800;
	}

	.log-entry.cmd .log-level {
		color: var(--m3c-primary);
	}
</style>
