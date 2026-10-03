import { settings } from './settings.svelte';

export interface ConfirmRequest {
	title: string;
	message: string;
	confirmText?: string;
	/** Always ask, even when write confirmations are turned off. */
	force?: boolean;
}

interface Pending extends ConfirmRequest {
	resolve: (ok: boolean) => void;
}

export const confirmState = $state<{ pending: Pending | null }>({ pending: null });

/** Ask the user to confirm an action that writes to the device. */
export function confirmAction(req: ConfirmRequest): Promise<boolean> {
	if (!settings.confirmWrites && !req.force) return Promise.resolve(true);
	confirmState.pending?.resolve(false);
	return new Promise((resolve) => {
		confirmState.pending = { ...req, resolve };
	});
}

export function settleConfirm(ok: boolean) {
	const p = confirmState.pending;
	confirmState.pending = null;
	p?.resolve(ok);
}
