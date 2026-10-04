<script lang="ts">
	import { TabsLink } from 'm3-svelte';
	import { resolve } from '$app/paths';
	import iconBoard from '@ktibow/iconset-material-symbols/developer-board-outline';
	import iconMemory from '@ktibow/iconset-material-symbols/memory-outline';
	import iconTune from '@ktibow/iconset-material-symbols/tune';
	import iconLog from '@ktibow/iconset-material-symbols/receipt-long-outline';
	import type { DataPanel } from '#lib/nav.js';
	import HmiInfo from './HmiInfo.svelte';
	import MotorInfo from './MotorInfo.svelte';
	import DriveParams from './DriveParams.svelte';
	import LogView from './LogView.svelte';

	let { panel }: { panel: DataPanel } = $props();

	const href = (p: DataPanel) => resolve('/data/[panel=panel]', { panel: p });
</script>

<div class="page">
	<div class="tabs">
		<!-- Each tab is its own URL; keep the scroll position when switching between them. -->
		<TabsLink
			tab={panel}
			data-sveltekit-noscroll
			items={[
				{ name: 'Display', value: 'display', icon: iconBoard, href: href('display') },
				{ name: 'Motor', value: 'motor', icon: iconMemory, href: href('motor') },
				{ name: 'Drive', value: 'drive', icon: iconTune, href: href('drive') },
				{ name: 'Activity', value: 'activity', icon: iconLog, href: href('activity') }
			]}
		/>
	</div>

	<!-- Keep panels mounted so switching tabs doesn't throw away what was read. -->
	<div hidden={panel !== 'display'}><HmiInfo active={panel === 'display'} /></div>
	<div hidden={panel !== 'motor'}><MotorInfo active={panel === 'motor'} /></div>
	<div hidden={panel !== 'drive'}><DriveParams active={panel === 'drive'} /></div>
	{#if panel === 'activity'}<div class="activity"><LogView /></div>{/if}
</div>

<style>
	.tabs {
		position: sticky;
		top: 4rem;
		z-index: 2;
		background: var(--m3c-surface);
	}

	.activity {
		padding-top: 1rem;
	}

	.tabs :global(.m3-container) {
		background: transparent;
	}
</style>
