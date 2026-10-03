<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button, Icon } from 'm3-svelte';
	import iconHome from '@ktibow/iconset-material-symbols/home-outline';
	import iconSearchOff from '@ktibow/iconset-material-symbols/search-off';
</script>

<div class="page">
	<section class="surface">
		<div class="empty-state">
			<div class="empty-icon"><Icon icon={iconSearchOff} size={36} /></div>
			<h2>{page.status === 404 ? 'Page not found' : 'Something went wrong'}</h2>
			<p>
				{page.status === 404
					? 'There’s nothing at this address.'
					: (page.error?.message ?? 'An unexpected error occurred.')}
			</p>
			<Button variant="filled" iconType="left" href={resolve('/')}>
				<Icon icon={iconHome} />
				Back to overview
			</Button>
		</div>
	</section>
</div>
