<script lang="ts">
	import { tick } from 'svelte';
	import { Button, Chip, Icon, snackbar } from 'm3-svelte';
	import iconCopy from '@ktibow/iconset-material-symbols/content-copy-outline';
	import iconClear from '@ktibow/iconset-material-symbols/delete-sweep-outline';
	import iconLog from '@ktibow/iconset-material-symbols/receipt-long-outline';
	import { app, type LogLevel } from '#lib/state.svelte.js';

	const LEVELS: { id: LogLevel; label: string }[] = [
		{ id: 'cmd', label: 'Commands' },
		{ id: 'success', label: 'Success' },
		{ id: 'info', label: 'Info' },
		{ id: 'warn', label: 'Warnings' },
		{ id: 'error', label: 'Errors' }
	];

	let hidden = $state<Set<LogLevel>>(new Set());
	let scroller: HTMLDivElement | undefined = $state();
	let stickToBottom = true;

	const visible = $derived(app.logs.filter((e) => !hidden.has(e.level)));

	function toggle(level: LogLevel) {
		const next = new Set(hidden);
		if (next.has(level)) next.delete(level);
		else next.add(level);
		hidden = next;
	}

	function formatTime(d: Date): string {
		return d.toLocaleTimeString(undefined, {
			hour12: false,
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			fractionalSecondDigits: 1
		});
	}

	function asText() {
		return visible
			.map((e) => `${e.timestamp.toISOString()} ${e.level.toUpperCase().padEnd(7)} ${e.message}`)
			.join('\n');
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(asText());
			snackbar('Log copied');
		} catch {
			snackbar('Couldn’t copy to clipboard');
		}
	}

	function onscroll() {
		if (!scroller) return;
		stickToBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 24;
	}

	$effect(() => {
		visible.length;
		if (stickToBottom && scroller) tick().then(() => scroller!.scrollTo({ top: scroller!.scrollHeight }));
	});
</script>

<div class="page">
	<div class="toolbar">
		<div class="filters">
			{#each LEVELS as level (level.id)}
				<Chip variant="general" selected={!hidden.has(level.id)} onclick={() => toggle(level.id)}>
					{level.label}
				</Chip>
			{/each}
		</div>
		<div class="actions">
			<Button variant="text" iconType="left" onclick={copy} disabled={!visible.length}>
				<Icon icon={iconCopy} />
				Copy
			</Button>
			<Button variant="text" iconType="left" onclick={() => app.clearLogs()} disabled={!app.logs.length}>
				<Icon icon={iconClear} />
				Clear
			</Button>
		</div>
	</div>

	<div class="surface log" bind:this={scroller} {onscroll}>
		{#if visible.length === 0}
			<div class="empty-state">
				<div class="empty-icon"><Icon icon={iconLog} size={36} /></div>
				<h2>{app.logs.length ? 'Nothing matches' : 'No activity yet'}</h2>
				<p>Commands sent to the bike and their results show up here.</p>
			</div>
		{:else}
			{#each visible as entry}
				<div class="entry {entry.level}">
					<span class="time mono">{formatTime(entry.timestamp)}</span>
					<span class="level">{entry.level}</span>
					<span class="msg mono">{entry.message}</span>
				</div>
			{/each}
		{/if}
	</div>
</div>

<style>
	.toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.filters,
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.log {
		height: calc(100dvh - 15rem);
		min-height: 18rem;
		overflow-y: auto;
		padding: 0.5rem;
		scrollbar-color: var(--m3c-outline-variant) transparent;
	}

	.entry {
		display: grid;
		grid-template-columns: auto 5.5rem 1fr;
		align-items: baseline;
		gap: 0.75rem;
		padding: 0.375rem 0.75rem;
		border-radius: var(--m3-shape-small);
		line-height: 1.5;

		&:hover {
			background: var(--m3c-surface-container);
		}
	}

	.time {
		color: var(--m3c-on-surface-variant);
		font-size: 0.75rem;
	}

	.level {
		@apply --m3-label-small;
		justify-self: start;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		padding: 0.125rem 0.5rem;
		border-radius: var(--m3-shape-full);
		background: var(--m3c-surface-container-highest);
		color: var(--m3c-on-surface-variant);
	}

	.msg {
		color: var(--m3c-on-surface);
		overflow-wrap: anywhere;
	}

	.success .level {
		background: color-mix(in oklab, var(--ok) 18%, transparent);
		color: var(--ok);
	}

	.warn .level {
		background: color-mix(in oklab, var(--warn) 18%, transparent);
		color: var(--warn);
	}

	.error .level {
		background: var(--m3c-error-container);
		color: var(--m3c-on-error-container);
	}

	.error .msg {
		color: var(--m3c-error);
	}

	.cmd .level {
		background: var(--m3c-primary-container);
		color: var(--m3c-on-primary-container);
	}

	@media (width < 37.5rem) {
		.entry {
			grid-template-columns: auto 1fr;
			gap: 0.25rem 0.75rem;
		}

		.msg {
			grid-column: 1 / -1;
		}

		.log {
			height: calc(100dvh - 18rem);
		}
	}
</style>
