import type { IconifyIcon } from '@iconify/types';
import iconHome from '@ktibow/iconset-material-symbols/home-outline';
import iconHomeFilled from '@ktibow/iconset-material-symbols/home';
import iconUnlock from '@ktibow/iconset-material-symbols/lock-open-outline';
import iconUnlockFilled from '@ktibow/iconset-material-symbols/lock-open';
import iconData from '@ktibow/iconset-material-symbols/database-outline';
import iconDataFilled from '@ktibow/iconset-material-symbols/database';
import iconService from '@ktibow/iconset-material-symbols/build-outline';
import iconServiceFilled from '@ktibow/iconset-material-symbols/build';
import iconSettings from '@ktibow/iconset-material-symbols/settings-outline';
import iconSettingsFilled from '@ktibow/iconset-material-symbols/settings';
import iconChecklist from '@ktibow/iconset-material-symbols/checklist';

export interface NavDestination {
	/** Top-level path segment, e.g. '/unlock'. Sub-routes (like /data/motor) belong to it. */
	path: '/' | '/unlock' | '/service' | '/data' | '/settings' | '/compatibility';
	label: string;
	icon: IconifyIcon;
	iconActive: IconifyIcon;
	/** Only reachable while a device is connected; otherwise redirect to the overview. */
	requiresDevice: boolean;
}

export const NAV: NavDestination[] = [
	{ path: '/', label: 'Overview', icon: iconHome, iconActive: iconHomeFilled, requiresDevice: false },
	{ path: '/unlock', label: 'Unlock', icon: iconUnlock, iconActive: iconUnlockFilled, requiresDevice: true },
	{ path: '/service', label: 'Service', icon: iconService, iconActive: iconServiceFilled, requiresDevice: true },
	{ path: '/data', label: 'Data', icon: iconData, iconActive: iconDataFilled, requiresDevice: true },
	{ path: '/settings', label: 'Settings', icon: iconSettings, iconActive: iconSettingsFilled, requiresDevice: false }
];

/** Pages reachable by link but not shown in the navigation bar. */
export const SECONDARY_PAGES: NavDestination[] = [
	{
		path: '/compatibility',
		label: 'Compatibility',
		icon: iconChecklist,
		iconActive: iconChecklist,
		requiresDevice: false
	}
];

/** The page a route ID belongs to (e.g. '/data/[panel=panel]' → Data). */
export function destinationFor(routeId: string | null): NavDestination | undefined {
	if (!routeId) return undefined;
	const top = '/' + (routeId.split('/')[1] ?? '');
	return [...NAV, ...SECONDARY_PAGES].find((d) => d.path === top);
}

export { DATA_PANELS, type DataPanel } from '../params.js';
