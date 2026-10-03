<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Button, Icon } from 'm3-svelte';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconDownload from '@ktibow/iconset-material-symbols/download';
	import { app } from '#lib/state.svelte.js';

	let {
		description,
		loaded,
		active,
		onread,
		children,
		footer
	}: {
		description: string;
		loaded: boolean;
		/** Whether the panel is on screen; it reads itself the first time it is. */
		active: boolean;
		onread: () => Promise<void>;
		children: Snippet;
		footer?: Snippet;
	} = $props();

	let reading = $state(false);
	let attempted = false;

	async function read() {
		if (app.busy) return;
		reading = true;
		app.busy = true;
		try {
			await onread();
		} finally {
			reading = false;
			app.busy = false;
		}
	}

	$effect(() => {
		if (active && !loaded && !attempted && !app.busy && app.connected) {
			attempted = true;
			read();
		}
	});
</script>

<div class="panel">
	<div class="toolbar">
		<p class="muted">{description}</p>
		<Button variant="tonal" iconType="left" onclick={read} disabled={app.busy}>
			<Icon icon={loaded ? iconRefresh : iconDownload} />
			{reading ? 'Reading…' : loaded ? 'Refresh' : 'Read'}
		</Button>
	</div>

	{#if loaded}
		<div class="surface table-wrap">
			{@render children()}
		</div>
		{@render footer?.()}
	{:else}
		<div class="surface placeholder muted">
			{reading ? 'Reading from device…' : 'Nothing read yet.'}
		</div>
	{/if}
</div>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding-top: 1rem;
	}

	.toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;

		p {
			@apply --m3-body-medium;
			margin: 0;
		}
	}

	.placeholder {
		@apply --m3-body-large;
		padding: 3rem 1rem;
		text-align: center;
	}
</style>
