<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button, Icon, TextFieldOutlined, snackbar } from 'm3-svelte';
	import iconSend from '@ktibow/iconset-material-symbols/send';
	import iconClear from '@ktibow/iconset-material-symbols/delete-sweep-outline';
	import iconCopy from '@ktibow/iconset-material-symbols/content-copy-outline';
	import iconBlock from '@ktibow/iconset-material-symbols/block';
	import { app } from '#lib/state.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { BLOCKED_COMMANDS, errorMessage, hexString } from '#lib/dayton.js';
	import { hex2 } from '#lib/format.js';

	interface Exchange {
		at: Date;
		cmd: number;
		payload: number[];
		ok: boolean;
		reply: string;
		replyCmd?: number;
		ms: number;
	}

	let cmdInput = $state('01');
	let payloadInput = $state('0a');
	let history = $state<Exchange[]>([]);
	let sending = $state(false);

	const parseHex = (s: string) =>
		s.trim() === ''
			? []
			: s
					.trim()
					.replace(/0x/gi, '')
					.split(/[\s,]+/)
					.flatMap((t) => (t.length > 2 ? t.match(/.{1,2}/g) ?? [] : [t]))
					.map((h) => parseInt(h, 16));

	const cmd = $derived(parseInt(cmdInput.trim().replace(/^0x/i, ''), 16));
	const payload = $derived(parseHex(payloadInput));
	const cmdValid = $derived(Number.isInteger(cmd) && cmd >= 0 && cmd <= 0xff);
	const payloadValid = $derived(payload.every((b) => Number.isInteger(b) && b >= 0 && b <= 0xff));
	const blocked = $derived(cmdValid ? BLOCKED_COMMANDS[cmd] : undefined);

	const PRESETS = [
		{ label: 'Protocol version', cmd: '01', payload: '0a' },
		{ label: 'System status', cmd: '01', payload: '09' },
		{ label: 'Wheel circumference', cmd: '18', payload: '05' },
		{ label: 'Battery SOC', cmd: '19', payload: '06' },
		{ label: 'Drive mode', cmd: '20', payload: '0f' },
		{ label: 'Live speed', cmd: '1b', payload: '' }
	];

	async function send() {
		if (!cmdValid || !payloadValid || blocked || sending) return;
		sending = true;
		const started = performance.now();
		const res = await app.device.sendCommand(cmd, new Uint8Array(payload));
		const ms = Math.round(performance.now() - started);
		const entry: Exchange = res.ok
			? { at: new Date(), cmd, payload, ok: true, reply: hexString(res.data) || '(empty ACK)', replyCmd: res.cmdId, ms }
			: { at: new Date(), cmd, payload, ok: false, reply: errorMessage(res.error), ms };
		history = [entry, ...history].slice(0, 200);
		app.log('cmd', `Console ${hex2(cmd)} [${hexString(new Uint8Array(payload))}] → ${entry.reply}`);
		sending = false;
	}

	async function copyHistory() {
		const text = history
			.slice()
			.reverse()
			.map((h) => `${h.at.toISOString()}  ${hex2(h.cmd)} ${hexString(new Uint8Array(h.payload))}  →  ${h.ok ? '' : 'ERR '}${h.reply}`)
			.join('\n');
		try {
			await navigator.clipboard.writeText(text);
			snackbar('Console history copied');
		} catch {
			snackbar('Couldn’t copy to clipboard');
		}
	}
</script>

{#if !settings.expertMode}
	<section class="panel">
		<h2>Expert mode is off</h2>
		<p>
			The console sends raw protocol commands straight to the display. Turn on Expert mode in
			<a href={resolve('/settings')}>Settings</a> to use it.
		</p>
	</section>
{:else}
	<section class="panel">
		<p>
			Sends one Dayton command and shows the raw reply. Replies start with the sub-command echo.
			Commands known to crash the display or rewrite its firmware are blocked.
		</p>
		<div class="presets">
			{#each PRESETS as p (p.label)}
				<button class="preset" onclick={() => ((cmdInput = p.cmd), (payloadInput = p.payload))}>
					{p.label}
				</button>
			{/each}
		</div>
		<form
			class="compose"
			onsubmit={(e) => {
				e.preventDefault();
				send();
			}}
		>
			<div class="cmd-field">
				<TextFieldOutlined label="Command (hex)" bind:value={cmdInput} error={!cmdValid || !!blocked} />
			</div>
			<div class="payload-field">
				<TextFieldOutlined label="Payload (hex bytes)" bind:value={payloadInput} error={!payloadValid} />
			</div>
			<Button variant="filled" iconType="left" type="submit" disabled={!cmdValid || !payloadValid || !!blocked || sending}>
				<Icon icon={iconSend} />
				{sending ? 'Sending…' : 'Send'}
			</Button>
		</form>
		{#if blocked}
			<div class="callout danger">
				<Icon icon={iconBlock} size={20} />
				<p>{hex2(cmd)} is blocked: {blocked}.</p>
			</div>
		{/if}
	</section>

	<section class="panel">
		<div class="panel-head">
			<h2>History</h2>
			<div class="panel-actions">
				<Button variant="text" iconType="left" onclick={copyHistory} disabled={!history.length}>
					<Icon icon={iconCopy} />
					Copy
				</Button>
				<Button variant="text" iconType="left" onclick={() => (history = [])} disabled={!history.length}>
					<Icon icon={iconClear} />
					Clear
				</Button>
			</div>
		</div>
		{#if !history.length}
			<p class="unsupported">No commands sent yet.</p>
		{:else}
			<ul class="history">
				{#each history as h, i (history.length - i)}
					<li class:err={!h.ok}>
						<div class="req mono">
							<span class="badge" class:accent={h.ok}>{hex2(h.cmd)}</span>
							{hexString(new Uint8Array(h.payload)) || '—'}
							<span class="muted meta">{h.ms} ms</span>
						</div>
						<div class="res mono">→ {h.reply}</div>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	.panel a {
		color: var(--m3c-primary);
	}

	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.preset {
		@apply --m3-label-large;
		height: 2rem;
		padding-inline: 0.875rem;
		border: 1px solid var(--m3c-outline-variant);
		border-radius: var(--m3-shape-small);
		background: transparent;
		color: var(--m3c-on-surface-variant);
		cursor: pointer;

		&:hover {
			background: var(--m3c-surface-container-high);
		}
	}

	.compose {
		display: grid;
		grid-template-columns: 9rem 1fr auto;
		gap: 0.75rem;
		align-items: center;
	}

	.history {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		max-height: 32rem;
		overflow-y: auto;

		li {
			display: flex;
			flex-direction: column;
			gap: 0.25rem;
			padding: 0.625rem 0.875rem;
			border-radius: var(--m3-shape-medium);
			background: var(--m3c-surface-container);
			overflow-wrap: anywhere;

			&.err .res {
				color: var(--m3c-error);
			}
		}
	}

	.req {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.meta {
		margin-left: auto;
		font-size: 0.75rem;
	}

	.res {
		color: var(--m3c-on-surface-variant);
	}

	@media (width < 37.5rem) {
		.compose {
			grid-template-columns: 1fr;
		}
	}
</style>
