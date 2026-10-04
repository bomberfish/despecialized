// SvelteKit loads this file directly in Node at build time, so it must not import app modules.
import { defineParams } from '@sveltejs/kit/params';

export const DATA_PANELS = ['display', 'motor', 'drive', 'activity'] as const;
export type DataPanel = (typeof DATA_PANELS)[number];

export const params = defineParams({
	/** One of the /data/* panels. */
	panel: (param): DataPanel | undefined =>
		(DATA_PANELS as readonly string[]).includes(param) ? (param as DataPanel) : undefined
});
