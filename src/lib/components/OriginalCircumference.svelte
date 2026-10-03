<script lang="ts">
	import { Button, Checkbox, Icon, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconNote from '@ktibow/iconset-material-symbols/edit-note';
	import iconCopy from '@ktibow/iconset-material-symbols/content-copy-outline';
	import iconCheck from '@ktibow/iconset-material-symbols/check-circle-outline';
	import iconWarning from '@ktibow/iconset-material-symbols/warning-outline';
	import { app, bikeKey } from '#lib/state.svelte.js';
	import {
		CIRC_MAX,
		CIRC_MIN,
		DEFAULT_CIRCUMFERENCE,
		confirmOriginal,
		isValidCirc,
		setOriginal
	} from '#lib/original.svelte.js';

	const key = $derived(app.bike ? bikeKey(app.bike) : '');
	const record = $derived(app.original);
	const mm = $derived(app.originalCirc);

	let editing = $state(false);
	let draft = $state('');
	const draftMm = $derived(Number(draft.trim()));
	const draftValid = $derived(isValidCirc(draftMm));

	const recordedOn = $derived(
		record ? new Date(record.recordedAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : ''
	);
	// A first reading that isn't the usual factory value may mean the bike was already modified.
	const suspicious = $derived(
		record?.source === 'first-read' && record.mm !== DEFAULT_CIRCUMFERENCE
	);

	function startEdit() {
		draft = String(mm);
		editing = true;
	}

	function save() {
		if (!draftValid || !key) return;
		setOriginal(key, draftMm);
		editing = false;
		snackbar(`Original circumference set to ${draftMm} mm`);
	}

	async function copy() {
		const text = `Specialized Turbo ${app.bike?.bikeSerial ?? ''} — original wheel circumference: ${mm} mm`;
		try {
			await navigator.clipboard.writeText(text.replace('  ', ' '));
			snackbar('Copied — paste it somewhere safe');
		} catch {
			snackbar('Couldn’t copy to clipboard');
		}
	}
</script>

<section class="card original" class:confirmed={record?.confirmed}>
	<div class="head">
		<div class="icon"><Icon icon={iconNote} size={24} /></div>
		<div class="head-text">
			<h2>Your original circumference</h2>
			<span class="muted">
				{#if !record}
					Not recorded yet
				{:else if record.source === 'first-read'}
					Read from this bike on {recordedOn}
				{:else}
					Entered by you on {recordedOn}
				{/if}
			</span>
		</div>
	</div>

	{#if editing}
		<div class="edit">
			<TextFieldOutlined
				label="Original circumference (mm)"
				bind:value={draft}
				inputmode="numeric"
				error={!draftValid}
				enter={save}
			/>
			<span class="muted small">Between {CIRC_MIN} and {CIRC_MAX} mm.</span>
			<div class="row">
				<Button variant="text" onclick={() => (editing = false)}>Cancel</Button>
				<Button variant="filled" onclick={save} disabled={!draftValid}>Save</Button>
			</div>
		</div>
	{:else}
		<div class="value-row">
			<span class="value">{mm}<span class="unit">mm</span></span>
			<div class="row">
				<Button variant="text" iconType="left" onclick={copy}>
					<Icon icon={iconCopy} />
					Copy
				</Button>
				<Button variant="outlined" onclick={startEdit}>Change</Button>
			</div>
		</div>
	{/if}

	{#if suspicious}
		<div class="note warn">
			<Icon icon={iconWarning} size={20} />
			<p>
				This bike reported {record?.mm} mm the first time it was connected, which isn’t the usual
				{DEFAULT_CIRCUMFERENCE} mm. If it had already been modified (with this app or another tool),
				enter the true factory value.
			</p>
		</div>
	{/if}

	{#if record?.confirmed}
		<div class="note ok">
			<Icon icon={iconCheck} size={20} />
			<p>You’ve noted this down. You’ll need it to restore the bike to stock.</p>
		</div>
	{:else}
		<div class="note">
			<p>
				<strong>Write this number down somewhere safe</strong> — on paper, in your notes app, or
				take a photo. It’s the value you need to put your bike back to stock. This browser remembers
				it, but clearing site data or using another computer will lose it, and the bike itself
				doesn’t keep a copy once it’s changed.
			</p>
		</div>
		<label class="ack">
			<Checkbox>
				<input
					type="checkbox"
					checked={false}
					disabled={!key || editing}
					onchange={(e) => e.currentTarget.checked && confirmOriginal(key)}
				/>
			</Checkbox>
			<span>I’ve written down <strong>{mm} mm</strong> as my original circumference.</span>
		</label>
	{/if}
</section>

<style>
	.original {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.5rem;
		border-radius: var(--m3-shape-extra-large);
		background: var(--m3c-surface-container-low);
		outline: 2px solid color-mix(in oklab, var(--m3c-primary) 55%, transparent);

		&.confirmed {
			outline: none;
		}
	}

	.head {
		display: flex;
		align-items: center;
		gap: 1rem;

		h2 {
			@apply --m3-title-medium;
			margin: 0;
		}
	}

	.head-text {
		display: flex;
		flex-direction: column;
		@apply --m3-body-small;
	}

	.icon {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		flex-shrink: 0;
		border-radius: var(--m3-shape-medium);
		background: var(--m3c-primary-container);
		color: var(--m3c-on-primary-container);
	}

	.value-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.value {
		@apply --m3-display-small;
		font-variant-numeric: tabular-nums;
	}

	.unit {
		@apply --m3-title-large;
		margin-left: 0.375rem;
		color: var(--m3c-on-surface-variant);
	}

	.row {
		display: flex;
		gap: 0.5rem;
		justify-content: flex-end;
	}

	.edit {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.small {
		@apply --m3-body-small;
	}

	.note {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		padding: 0.875rem 1rem;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);

		p {
			@apply --m3-body-medium;
			margin: 0;
		}

		> :global(svg) {
			flex-shrink: 0;
			margin-top: 0.125rem;
		}

		&.warn {
			background: color-mix(in oklab, var(--warn) 14%, var(--m3c-surface));
			color: var(--warn);
			p {
				color: var(--m3c-on-surface);
			}
		}

		&.ok {
			color: var(--ok);
			p {
				color: var(--m3c-on-surface-variant);
			}
		}
	}

	.ack {
		@apply --m3-body-large;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		cursor: pointer;
	}
</style>
