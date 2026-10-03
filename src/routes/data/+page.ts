import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';

// /data has no content of its own; land on the first panel.
export const load = () => {
	redirect(307, resolve('/data/[panel=panel]', { panel: 'display' }));
};
