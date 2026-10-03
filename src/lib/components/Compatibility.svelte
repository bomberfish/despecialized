<script lang="ts">
	import { Icon } from 'm3-svelte';
	import iconVerified from '@ktibow/iconset-material-symbols/verified-outline';
	import iconCheck from '@ktibow/iconset-material-symbols/check-circle-outline';
	import iconHelp from '@ktibow/iconset-material-symbols/help-outline';
	import iconBlock from '@ktibow/iconset-material-symbols/block';
	import iconOpen from '@ktibow/iconset-material-symbols/open-in-new';
	import iconScience from '@ktibow/iconset-material-symbols/science-outline';
	import type { IconifyIcon } from '@iconify/types';
	import {
		COMPAT_GROUPS,
		COMPAT_SOURCES,
		TESTED_BIKE,
		type CompatStatus
	} from '#lib/compatibility.js';

	const ICONS: Record<CompatStatus, IconifyIcon> = {
		tested: iconVerified,
		expected: iconCheck,
		maybe: iconHelp,
		unsupported: iconBlock
	};
</script>

<div class="page narrow">
	<section class="intro">
		<div class="intro-icon"><Icon icon={iconScience} size={28} /></div>
		<div>
			<h2>Tested on a {TESTED_BIKE}</h2>
			<p>
				Despecialized talks to Specialized’s <strong>MasterMind TCD-W 2</strong> display over USB.
				It was developed and tested on one bike only, so your mileage may vary on other models — the
				list below is based on which bikes ship with compatible displays, not on testing.
			</p>
		</div>
	</section>

	{#each COMPAT_GROUPS as group (group.status)}
		<section class="group {group.status}">
			<header>
				<span class="status-icon"><Icon icon={ICONS[group.status]} size={22} /></span>
				<div>
					<h3>{group.title}</h3>
					<span class="display">{group.display}</span>
				</div>
			</header>
			<p class="summary">{group.summary}</p>
			<ul>
				{#each group.models as model (model.name)}
					<li>
						<span class="model">{model.name}</span>
						{#if model.years}<span class="years">{model.years}</span>{/if}
						{#if model.note}<span class="note">{model.note}</span>{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/each}

	<section class="sources">
		<h3>Sources</h3>
		<p class="muted">
			Model lists come from retailer fitment listings for each display part. If you try
			Despecialized on another bike, the Log page shows exactly what the display reported.
		</p>
		<ul>
			{#each COMPAT_SOURCES as source (source.href)}
				<li>
					<a href={source.href} target="_blank" rel="noopener noreferrer">
						{source.label}
						<Icon icon={iconOpen} size={16} />
					</a>
				</li>
			{/each}
		</ul>
	</section>
</div>

<style>
	.narrow {
		max-width: 48rem;
	}

	.intro {
		display: flex;
		gap: 1rem;
		padding: 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		background:
			radial-gradient(
				90% 120% at 0% 0%,
				color-mix(in oklab, var(--m3c-primary) 16%, transparent),
				transparent 70%
			),
			var(--m3c-surface-container-low);

		h2 {
			@apply --m3-title-large;
			margin: 0 0 0.375rem;
		}

		p {
			@apply --m3-body-medium;
			margin: 0;
			color: var(--m3c-on-surface-variant);
		}

		strong {
			color: var(--m3c-on-surface);
		}
	}

	.intro-icon {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 3.5rem;
		height: 3.5rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-primary);
		color: var(--m3c-on-primary);
	}

	.group {
		--tone: var(--m3c-on-surface-variant);
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1.25rem 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		background: var(--m3c-surface-container-low);

		&.tested {
			--tone: var(--m3c-primary);
			outline: 1px solid color-mix(in oklab, var(--m3c-primary) 45%, transparent);
		}
		&.expected {
			--tone: var(--ok);
		}
		&.maybe {
			--tone: var(--warn);
		}
		&.unsupported {
			background: transparent;
			outline: 1px solid var(--m3c-outline-variant);
		}

		header {
			display: flex;
			align-items: center;
			gap: 0.875rem;
		}

		h3 {
			@apply --m3-title-medium;
			margin: 0;
		}
	}

	.status-icon {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		flex-shrink: 0;
		border-radius: var(--m3-shape-full);
		color: var(--tone);
		background: color-mix(in oklab, var(--tone) 16%, transparent);
	}

	.display {
		@apply --m3-label-medium;
		color: var(--tone);
	}

	.summary {
		@apply --m3-body-medium;
		margin: 0;
		color: var(--m3c-on-surface-variant);
	}

	.group ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		border-radius: var(--m3-shape-large);
		overflow: hidden;
	}

	.group li {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		padding: 0.75rem 1rem;
		background: var(--m3c-surface-container);
	}

	.unsupported li {
		background: var(--m3c-surface-container-low);
	}

	.model {
		@apply --m3-body-large;
	}

	.years {
		@apply --m3-label-medium;
		padding: 0.125rem 0.5rem;
		border-radius: var(--m3-shape-full);
		background: var(--m3c-surface-container-highest);
		color: var(--m3c-on-surface-variant);
	}

	.note {
		@apply --m3-body-small;
		color: var(--m3c-on-surface-variant);
		flex-basis: 100%;
	}

	.sources {
		padding: 0.5rem 0.25rem;

		h3 {
			@apply --m3-title-small;
			margin: 0 0 0.25rem;
		}

		p {
			@apply --m3-body-small;
			margin: 0 0 0.5rem;
		}

		ul {
			@apply --m3-body-small;
			margin: 0;
			padding-left: 1.25rem;
		}

		a {
			display: inline-flex;
			align-items: center;
			gap: 0.25rem;
			color: var(--m3c-primary);
		}
	}

	@media (width < 37.5rem) {
		.intro {
			flex-direction: column;
			padding: 1.25rem;
		}

		.group {
			padding: 1.25rem;
		}
	}
</style>
