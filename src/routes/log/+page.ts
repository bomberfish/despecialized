import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';

// The activity log moved under Data; keep old links working.
export const load = () => {
	redirect(307, resolve('/data/[panel=panel]', { panel: 'activity' }));
};
