<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Icon } from 'm3-svelte';
	import iconBack from '@ktibow/iconset-material-symbols/arrow-back';
	import { toolFor } from '#lib/service-tools.js';

	let { children } = $props();

	const tool = $derived(toolFor(page.route.id));
</script>

<svelte:head>
	{#if tool}<title>{tool.title} · Service · Despecialized</title>{/if}
</svelte:head>

<div class="page service">
	{#if tool}
		<header class="tool-head">
			<a class="back" href={resolve('/service')} aria-label="Back to Service">
				<Icon icon={iconBack} size={24} />
			</a>
			<div class="tool-icon"><Icon icon={tool.icon} size={24} /></div>
			<div>
				<h2>{tool.title}</h2>
				<p class="muted">{tool.summary}</p>
			</div>
		</header>
	{/if}
	{@render children()}
</div>

<style>
	.service {
		max-width: 56rem;
	}

	.tool-head {
		display: flex;
		align-items: center;
		gap: 0.75rem;

		h2 {
			@apply --m3-title-large;
			margin: 0;
		}

		p {
			@apply --m3-body-small;
			margin: 0;
		}
	}

	.back {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		flex-shrink: 0;
		border-radius: var(--m3-shape-full);
		color: var(--m3c-on-surface-variant);
		transition: background-color var(--m3-easing-fast);

		&:hover {
			background: var(--m3c-surface-container-high);
		}
	}

	.tool-icon {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		flex-shrink: 0;
		border-radius: var(--m3-shape-medium);
		background: var(--m3c-primary-container);
		color: var(--m3c-on-primary-container);
	}
</style>
