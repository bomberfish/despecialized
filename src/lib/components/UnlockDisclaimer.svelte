<script lang="ts">
	import { Button, Checkbox, Icon } from 'm3-svelte';
	import iconGavel from '@ktibow/iconset-material-symbols/gavel';
	import { settings } from '#lib/settings.svelte.js';

	let understood = $state(false);
</script>

<section class="gate">
	<div class="gate-icon"><Icon icon={iconGavel} size={32} /></div>
	<h2>Before you unlock</h2>
	<p class="lead">
		This page modifies the speed at which your bike’s motor stops assisting. Please read and accept
		the following.
	</p>

	<ul>
		<li>
			<strong>It may make your bike illegal on public roads.</strong> E-bikes are legally limited to
			assisting up to a set speed — for example 25 km/h in the EU, UK and Australia, and 20 or 28 mph
			depending on class in the US. Above that, a bike can be classed as a moped or motor vehicle that
			needs registration, insurance, a licence and a helmet, and may be banned from bike paths.
		</li>
		<li>
			<strong>It may void your warranty and insurance.</strong> Specialized and your insurer may
			refuse claims on a bike whose assist limit has been altered.
		</li>
		<li>
			<strong>Your displayed speed won’t match your real speed.</strong> The unlock works by telling
			the motor the wheel is smaller than it is, so the display, odometer, the Specialized app and
			any rides recorded from the bike will all read low.
		</li>
		<li>
			<strong>It changes how the bike behaves.</strong> Higher assist speeds put more load on the
			motor, battery, brakes and tyres, and reduce range.
		</li>
		<li>
			<strong>You are responsible.</strong> Despecialized is an unofficial tool, not affiliated with
			or endorsed by Specialized, and is provided as-is with no warranty. You use it entirely at your
			own risk, and you are responsible for complying with the laws where you ride.
		</li>
	</ul>

	<label class="ack">
		<Checkbox><input type="checkbox" bind:checked={understood} /></Checkbox>
		<span>
			I understand these risks and will only use a modified assist limit where it’s legal, such as
			on private land.
		</span>
	</label>

	<div class="actions">
		<Button
			variant="filled"
			size="m"
			disabled={!understood}
			onclick={() => (settings.unlockDisclaimerAccepted = true)}
		>
			Continue
		</Button>
	</div>
</section>

<style>
	.gate {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 2rem;
		border-radius: var(--m3-shape-extra-large);
		background: var(--m3c-surface-container-low);
		outline: 1px solid color-mix(in oklab, var(--warn) 35%, transparent);

		h2 {
			@apply --m3-headline-small;
			margin: 0;
		}
	}

	.gate-icon {
		display: grid;
		place-items: center;
		width: 4rem;
		height: 4rem;
		border-radius: var(--m3-shape-large);
		background: color-mix(in oklab, var(--warn) 18%, transparent);
		color: var(--warn);
	}

	.lead {
		@apply --m3-body-large;
		margin: 0;
		color: var(--m3c-on-surface-variant);
	}

	ul {
		@apply --m3-body-medium;
		margin: 0;
		padding-left: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		color: var(--m3c-on-surface-variant);

		strong {
			color: var(--m3c-on-surface);
		}
	}

	.ack {
		@apply --m3-body-large;
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		padding: 1rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);
		cursor: pointer;
	}

	.actions {
		display: flex;
		justify-content: flex-end;
	}

	@media (width < 37.5rem) {
		.gate {
			padding: 1.25rem;
		}
	}
</style>
