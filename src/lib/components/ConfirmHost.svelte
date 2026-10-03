<script lang="ts">
	import { Button, Dialog } from 'm3-svelte';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import { confirmState, settleConfirm } from '#lib/confirm.svelte.js';

	let open = $state(false);
	let shown = $state({ title: '', message: '', confirmText: 'Write' });

	$effect(() => {
		const p = confirmState.pending;
		if (p) {
			shown = { title: p.title, message: p.message, confirmText: p.confirmText ?? 'Write' };
			open = true;
		}
	});

	// Dismissing the dialog any other way (Esc, backdrop, Cancel) counts as "no".
	let wasOpen = false;
	$effect(() => {
		if (wasOpen && !open && confirmState.pending) settleConfirm(false);
		wasOpen = open;
	});
</script>

<Dialog icon={iconWarning} headline={shown.title} bind:open>
	<p class="message">{shown.message}</p>
	{#snippet buttons()}
		<Button variant="text">Cancel</Button>
		<Button variant="filled" type="submit" onclick={() => settleConfirm(true)}>{shown.confirmText}</Button>
	{/snippet}
</Dialog>

<style>
	.message {
		margin: 0;
		white-space: pre-line;
	}
</style>
