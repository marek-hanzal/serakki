import { vi } from "vitest";

const electronHarness = vi.hoisted(() => {
	const relaunch = vi.fn();
	const exit = vi.fn();
	const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
	const appListeners = new Map<string, () => void>();
	const powerListeners = new Map<string, () => void>();
	const requestWindowMode = vi.fn();
	const openPath = vi.fn(() => Promise.resolve(""));
	const preferredSystemLanguages: {
		value: ReadonlyArray<string>;
	} = {
		value: [
			"cs-CZ",
			"en-GB",
		],
	};
	const browserWindow = {
		once: vi.fn(),
		webContents: {
			isDestroyed: () => false,
			getURL: () => "serakki://app/",
			send: vi.fn(),
		},
	};
	const userDataPath = {
		value: "",
	};
	return {
		relaunch,
		exit,
		appListeners,
		powerListeners,
		browserWindow,
		handlers,
		openPath,
		preferredSystemLanguages,
		requestWindowMode,
		userDataPath,
		module: {
			powerMonitor: {
				on: (event: string, listenerFn: () => void) =>
					powerListeners.set(event, listenerFn),
				removeListener: (event: string) => powerListeners.delete(event),
			},
			app: {
				relaunch,
				exit,
				getPreferredSystemLanguages: () => preferredSystemLanguages.value,
				getPath: () => userDataPath.value,
				once: (event: string, listener: () => void) => {
					const previous = appListeners.get(event);
					appListeners.set(
						event,
						previous === undefined
							? listener
							: () => {
									previous();
									listener();
								},
					);
				},
			},
			BrowserWindow: {
				fromWebContents: () => browserWindow,
				getAllWindows: () => [
					browserWindow,
				],
			},
			ipcMain: {
				handle: (
					channel: string,
					listener: (event: unknown, ...args: unknown[]) => unknown,
				) => handlers.set(channel, listener),
				removeHandler: (channel: string) => handlers.delete(channel),
			},
			shell: {
				openPath,
			},
		},
	};
});

vi.mock("electron", () => electronHarness.module);

export const readElectronHarness = () => electronHarness;
