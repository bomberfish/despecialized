<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Icon, snackbar } from 'm3-svelte';
	import iconRefresh from '@ktibow/iconset-material-symbols/refresh';
	import iconDownload from '@ktibow/iconset-material-symbols/download';
	import iconErase from '@ktibow/iconset-material-symbols/delete-outline';
	import iconCheck from '@ktibow/iconset-material-symbols/check-circle-outline';
	import iconOff from '@ktibow/iconset-material-symbols/cancel-outline';
	import iconInfo from '@ktibow/iconset-material-symbols/info-outline';
	import { app } from '#lib/state.svelte.js';
	import { confirmAction } from '#lib/confirm.svelte.js';
	import { errorMessage, hexString } from '#lib/dayton.js';
	import {
		SYSTEM_STATUS_BITS,
		download,
		eraseErrorLog,
		plausibleTime,
		readStoredLog,
		readSystemStatus,
		u32,
		type Probe,
		type StoredLog
	} from '#lib/service.js';

	let status = $state<Probe<number> | null>(null);
	let log = $state<StoredLog | null>(null);
	let progress = $state<string | null>(null);

	async function refreshStatus() {
		status = await readSystemStatus(app.device);
	}

	onMount(refreshStatus);

	async function readLog() {
		progress = 'Starting…';
		await app.task('Log read', async () => {
			log = await readStoredLog(app.device, (done, total) => {
				progress = total ? `Packet ${done} of ${total}` : `${done} packets`;
			});
			app.log('success', `Stored log read — ${log.format}, ${log.bytes.length} bytes`);
		});
		progress = null;
	}

	function exportLog() {
		if (!log) return;
		const serial = app.bike?.bikeSerial || 'bike';
		const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
		download(`despecialized-${serial}-${log.format}-log-${stamp}.bin`, log.bytes as BlobPart);
	}

	async function erase() {
		const ok = await confirmAction({
			title: 'Clear the error log?',
			message:
				'This permanently erases the stored error history on the display. Export it first if you might want it — dealers and warranty claims sometimes ask for it.',
			confirmText: 'Clear log',
			force: true
		});
		if (!ok) return;
		await app.task('Clear error log', async () => {
			const res = await eraseErrorLog(app.device);
			if (!res.ok) throw new Error(errorMessage(res.error));
			app.log('success', 'Error log cleared');
			snackbar('Error log cleared');
			log = null;
		});
	}

	// First 2 KB as offset + 16 bytes per line; the export has everything.
	const hexdump = $derived.by(() => {
		if (!log) return '';
		const lines: string[] = [];
		for (let o = 0; o < Math.min(log.bytes.length, 2048); o += 16) {
			lines.push(`${o.toString(16).padStart(4, '0')}  ${hexString(log.bytes.slice(o, o + 16))}`);
		}
		return lines.join('\n');
	});

	// Event records usually start with a Unix timestamp.
	const recordTime = (r: Uint8Array) => plausibleTime(u32(r, 0));
</script>

<section class="panel">
	<div class="panel-head">
		<h2>System status</h2>
		<Button variant="text" iconType="left" onclick={refreshStatus} disabled={app.busy}>
			<Icon icon={iconRefresh} />
			Refresh
		</Button>
	</div>
	{#if !status}
		<p class="unsupported">Reading…</p>
	{:else if status.status !== 'ok'}
		<p class="unsupported">This display doesn’t report system status ({status.reason}).</p>
	{:else}
		<ul class="flags">
			{#each SYSTEM_STATUS_BITS as flag (flag.bit)}
				{@const on = (status.value & flag.bit) !== 0}
				<li class:on class={flag.tone}>
					<Icon icon={on ? iconCheck : iconOff} size={20} />
					{flag.label}
				</li>
			{/each}
		</ul>
		<p class="mono muted small">Raw bitmask 0x{status.value.toString(16).padStart(4, '0')}</p>
	{/if}
</section>

<section class="panel">
	<div class="panel-head">
		<h2>Stored event & error log</h2>
		<div class="panel-actions">
			<Button variant="tonal" iconType="left" onclick={readLog} disabled={app.busy}>
				<Icon icon={iconDownload} />
				{progress ?? (log ? 'Read again' : 'Read log')}
			</Button>
		</div>
	</div>
	<p>
		The display keeps a history of motor, battery and system events. Reading it is safe; it doesn’t
		change anything on the bike.
	</p>

	{#if log}
		<div class="kv">
			<div><span class="k">Format</span><span class="v">{log.format === 'error' ? 'Error log' : log.format === 'event' ? 'Event log' : 'Empty'}</span></div>
			<div><span class="k">Size</span><span class="v">{log.bytes.length} bytes</span></div>
			<div><span class="k">{log.format === 'event' ? 'Records' : 'Packets'}</span><span class="v">{log.format === 'event' ? log.records.length : log.packets}</span></div>
		</div>

		{#if log.format === 'empty'}
			<p class="unsupported">The log is empty.</p>
		{:else if log.format === 'event'}
			<div class="surface table-wrap">
				<table class="data">
					<thead><tr><th>#</th><th>Time</th><th>Record</th></tr></thead>
					<tbody>
						{#each log.records.slice(-200).reverse() as rec, i (i)}
							{@const t = recordTime(rec)}
							<tr>
								<td class="mono muted">{log.records.length - i}</td>
								<td class:muted={!t}>{t ? t.toLocaleString() : '—'}</td>
								<td class="mono">{hexString(rec)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if log.records.length > 200}<p class="muted small">Showing the newest 200 records — export for the full log.</p>{/if}
		{:else}
			<pre class="hexdump mono">{hexdump}</pre>
		{/if}

		<div class="callout">
			<Icon icon={iconInfo} size={20} />
			<p>
				Record layouts differ between bike models, so entries are shown raw. Export the log to
				keep a copy, compare over time, or share it with someone helping you diagnose a fault.
			</p>
		</div>

		<div class="panel-actions">
			<Button variant="outlined" iconType="left" onclick={exportLog} disabled={log.bytes.length === 0}>
				<Icon icon={iconDownload} />
				Export .bin
			</Button>
		</div>
	{/if}
</section>

<section class="panel">
	<div class="panel-head">
		<h2>Clear error log</h2>
		<Button variant="outlined" iconType="left" onclick={erase} disabled={app.busy}>
			<Icon icon={iconErase} />
			Clear log
		</Button>
	</div>
	<p>
		After fixing a fault, clear old errors so new ones are easy to spot. This can’t be undone.
	</p>
</section>

<style>
	.flags {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		gap: 0.5rem;

		li {
			display: flex;
			align-items: center;
			gap: 0.625rem;
			padding: 0.625rem 0.875rem;
			border-radius: var(--m3-shape-medium);
			background: var(--m3c-surface-container);
			color: var(--m3c-on-surface-variant);
			@apply --m3-body-medium;

			&.on {
				color: var(--m3c-on-surface);
			}
			&.on.ok > :global(svg) {
				color: var(--ok);
			}
			&.on.warn {
				background: color-mix(in oklab, var(--warn) 14%, var(--m3c-surface));
			}
			&.on.warn > :global(svg) {
				color: var(--warn);
			}
			&:not(.on) {
				opacity: 0.6;
			}
		}
	}

	.small {
		@apply --m3-body-small;
		margin: 0;
	}

	.hexdump {
		margin: 0;
		padding: 1rem;
		max-height: 24rem;
		overflow: auto;
		border-radius: var(--m3-shape-large);
		background: var(--m3c-surface-container);
		white-space: pre;
	}
</style>
