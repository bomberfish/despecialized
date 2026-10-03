<script lang="ts">
	import { Button, Icon } from 'm3-svelte';
	import iconUsb from '@ktibow/iconset-material-symbols/usb';
	import { app } from '#lib/state.svelte.js';

	let { message }: { message: string } = $props();
</script>

<section class="surface">
	<div class="empty-state">
		<div class="empty-icon"><Icon icon={iconUsb} size={36} /></div>
		<h2>No device connected</h2>
		<p>{message}</p>
		<Button variant="filled" iconType="left" onclick={() => app.connect()} disabled={app.connecting}>
			<Icon icon={iconUsb} />
			Connect
		</Button>
	</div>
</section>
