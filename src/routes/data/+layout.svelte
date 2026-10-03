<script lang="ts">
	import { page } from '$app/state';
	import DeviceData from '#lib/components/DeviceData.svelte';
	import type { DataPanel } from '#lib/nav.js';

	let { children } = $props();

	// The panels live here, not in the child page, so switching between /data/* routes keeps
	// whatever each panel has already read from the bike.
	const panel = $derived((page.params.panel ?? 'display') as DataPanel);
</script>

<DeviceData {panel} />
{@render children()}
