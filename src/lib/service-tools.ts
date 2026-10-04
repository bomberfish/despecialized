import type { IconifyIcon } from '@iconify/types';
import iconBattery from '@ktibow/iconset-material-symbols/battery-charging-full';
import iconDiagnostics from '@ktibow/iconset-material-symbols/troubleshoot';
import iconRide from '@ktibow/iconset-material-symbols/tune';
import iconMotor from '@ktibow/iconset-material-symbols/settings-motion-mode';
import iconComponents from '@ktibow/iconset-material-symbols/device-hub';
import iconMaintenance from '@ktibow/iconset-material-symbols/event-repeat';
import iconConsole from '@ktibow/iconset-material-symbols/terminal';
import iconLock from '@ktibow/iconset-material-symbols/shield-outline';
import iconIdentity from '@ktibow/iconset-material-symbols/badge-outline';

export interface ServiceTool {
	slug: 'battery' | 'diagnostics' | 'ride' | 'motor' | 'components' | 'maintenance' | 'console' | 'lock' | 'identity';
	title: string;
	summary: string;
	icon: IconifyIcon;
	/** Only shown when expert mode is on. */
	expert?: boolean;
}

export const SERVICE_TOOLS: ServiceTool[] = [
	{
		slug: 'diagnostics',
		title: 'Diagnostics',
		summary: 'System status, stored event & error logs, clear the error log',
		icon: iconDiagnostics
	},
	{
		slug: 'battery',
		title: 'Battery',
		summary: 'Health, charge cycles, capacity and charge limit',
		icon: iconBattery
	},
	{
		slug: 'ride',
		title: 'Ride settings',
		summary: 'Assist support, peak power, acceleration, drive mode, beeper',
		icon: iconRide
	},
	{
		slug: 'motor',
		title: 'Motor',
		summary: 'Calibration, live speed & torque test, counters, gear ratio',
		icon: iconMotor
	},
	{
		slug: 'components',
		title: 'Components',
		summary: 'Scan the radar, remote, junction box, hub and torque sensor',
		icon: iconComponents
	},
	{
		slug: 'maintenance',
		title: 'Maintenance',
		summary: 'Service reminder, display clock & timezone, activation',
		icon: iconMaintenance
	},
	{
		slug: 'lock',
		title: 'Anti-theft locks',
		summary: 'Frame lock and battery lock status',
		icon: iconLock,
		expert: true
	},
	{
		slug: 'identity',
		title: 'HMI identity',
		summary: 'Read and write the bike serial, model string and model year',
		icon: iconIdentity,
		expert: true
	},
	{
		slug: 'console',
		title: 'Command console',
		summary: 'Send raw protocol commands and inspect replies',
		icon: iconConsole,
		expert: true
	}
];

export const toolFor = (routeId: string | null) =>
	SERVICE_TOOLS.find((t) => routeId === `/service/${t.slug}`);
