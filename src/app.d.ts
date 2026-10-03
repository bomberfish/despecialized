// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	// WebHID API types
	interface HIDDevice {
		opened: boolean;
		vendorId: number;
		productId: number;
		productName: string;
		serialNumber: string;
		open(): Promise<void>;
		close(): Promise<void>;
		forget?(): Promise<void>;
		sendReport(reportId: number, data: BufferSource): Promise<void>;
		addEventListener(type: 'inputreport', listener: (event: HIDInputReportEvent) => void): void;
		removeEventListener(
			type: 'inputreport',
			listener: (event: HIDInputReportEvent) => void
		): void;
	}

	interface HIDInputReportEvent extends Event {
		device: HIDDevice;
		reportId: number;
		data: DataView;
	}

	interface HIDDeviceFilter {
		vendorId?: number;
		productId?: number;
		usagePage?: number;
		usage?: number;
	}

	interface HIDDeviceRequestOptions {
		filters: HIDDeviceFilter[];
	}

	interface HIDConnectionEvent extends Event {
		device: HIDDevice;
	}

	interface HID extends EventTarget {
		addEventListener(
			type: 'connect' | 'disconnect',
			listener: (event: HIDConnectionEvent) => void
		): void;
		getDevices(): Promise<HIDDevice[]>;
		requestDevice(options: HIDDeviceRequestOptions): Promise<HIDDevice[]>;
	}

	interface Navigator {
		hid: HID;
	}
}

export {};
