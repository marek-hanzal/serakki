import type {
	BrowserWindow,
	IpcMain,
	IpcMainEvent,
	IpcMainInvokeEvent,
	WebFrameMain,
} from "electron";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { registerControlledWindowCloseFx } from "~electron/main/registerControlledWindowCloseFx";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";

type CloseListener = (event: { preventDefault(): void }) => void;
type IpcListener = (event: IpcMainEvent, ...args: unknown[]) => void;

const createHarness = () => {
	const windowListeners = new Map<string, CloseListener>();
	const webContentsListeners = new Map<string, (...args: never[]) => void>();
	const ipcListeners = new Map<string, Set<IpcListener>>();
	const send = vi.fn();
	const mainFrameState = {
		url: "serakki://app/",
	};
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The close protocol only reads frame identity and URL; no native frame exists in this headless test.
	const mainFrame = mainFrameState as WebFrameMain;
	const close = vi.fn();
	const destroy = vi.fn();
	const window = {
		close,
		destroy,
		isDestroyed: () => false,
		on: (event: string, listener: CloseListener) => {
			windowListeners.set(event, listener);
			return window;
		},
		once: (event: string, listener: CloseListener) => {
			windowListeners.set(event, listener);
			return window;
		},
		webContents: {
			id: 17,
			mainFrame,
			isDestroyed: () => false,
			once: (event: string, listener: (...args: never[]) => void) => {
				webContentsListeners.set(event, listener);
			},
			send,
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This headless window models the native close and webContents events exercised by the protocol.
	} as unknown as BrowserWindow;
	const ipc = {
		on: (channel: string, listener: IpcListener) => {
			const listeners = ipcListeners.get(channel) ?? new Set<IpcListener>();
			listeners.add(listener);
			ipcListeners.set(channel, listeners);
			return ipc;
		},
		removeListener: (channel: string, listener: IpcListener) => {
			ipcListeners.get(channel)?.delete(listener);
			return ipc;
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The in-memory IPC emitter models only listener registration and removal used by controlled close.
	} as unknown as Pick<IpcMain, "on" | "removeListener">;

	const trustedRenderer = {
		isTrustedIpcSenderFn: (event: IpcMainEvent | IpcMainInvokeEvent) =>
			event.sender.id === 17 &&
			event.senderFrame === mainFrame &&
			mainFrame.url.startsWith("serakki://app/"),
	} satisfies Pick<TrustedRenderer, "isTrustedIpcSenderFn">;
	Effect.runSync(
		registerControlledWindowCloseFx({
			window,
			ipc,
			trustedRenderer,
		}),
	);
	const emitIpc = (channel: string, ...args: unknown[]) => {
		const event = {
			sender: window.webContents,
			senderFrame: mainFrame,
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: This synthetic event supplies the sender and frame used by the close trust check.
		} as IpcMainEvent;
		for (const listener of ipcListeners.get(channel) ?? []) listener(event, ...args);
	};
	const requestClose = () => {
		const preventDefault = vi.fn();
		windowListeners.get("close")?.({
			preventDefault,
		});
		return preventDefault;
	};
	const emitWebContents = (event: string) => {
		webContentsListeners.get(event)?.();
	};

	return {
		close,
		destroy,
		emitIpc,
		mainFrame,
		setMainFrameUrl: (url: string) => {
			mainFrameState.url = url;
		},
		emitWebContents,
		requestClose,
		send,
	};
};

describe("registerControlledWindowCloseFx", () => {
	it("allows the window to close only after the renderer confirms completed shutdown", () => {
		const harness = createHarness();
		const preventDefault = harness.requestClose();

		expect(preventDefault).toHaveBeenCalledOnce();
		expect(harness.send).toHaveBeenCalledWith(SerakkiElectronApi.channels.beforeClose);
		expect(harness.close).not.toHaveBeenCalled();
		const duplicateClose = harness.requestClose();
		expect(duplicateClose).toHaveBeenCalledOnce();
		expect(harness.send).toHaveBeenCalledOnce();

		harness.emitIpc(SerakkiElectronApi.channels.closeReady);
		expect(harness.close).toHaveBeenCalledOnce();
		const recursiveClose = harness.requestClose();
		expect(recursiveClose).not.toHaveBeenCalled();
	});

	it("keeps the window open after failed renderer choreography and permits an explicit retry", () => {
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const harness = createHarness();
		harness.requestClose();
		harness.emitIpc(SerakkiElectronApi.channels.closeFailed, "disk full");

		expect(harness.close).not.toHaveBeenCalled();
		expect(consoleError).toHaveBeenCalledWith(
			"Serakki renderer controlled-close orchestration failed:",
			"disk full",
		);

		harness.requestClose();
		expect(harness.send).toHaveBeenCalledTimes(2);
		harness.emitIpc(SerakkiElectronApi.channels.closeReady);
		expect(harness.close).toHaveBeenCalledOnce();
	});
	it("routes an explicit renderer retry through the same guarded close handshake", () => {
		const harness = createHarness();
		harness.emitIpc(SerakkiElectronApi.channels.requestClose);
		expect(harness.close).toHaveBeenCalledOnce();

		const preventDefault = harness.requestClose();
		expect(preventDefault).toHaveBeenCalledOnce();
		expect(harness.send).toHaveBeenCalledWith(SerakkiElectronApi.channels.beforeClose);
	});

	it("allows an explicit force-close decision without another save acknowledgement", () => {
		const harness = createHarness();
		harness.requestClose();
		harness.emitIpc(SerakkiElectronApi.channels.closeFailed, "disk full");

		harness.emitIpc(SerakkiElectronApi.channels.forceClose);
		expect(harness.close).toHaveBeenCalledOnce();
		const preventDefault = harness.requestClose();
		expect(preventDefault).not.toHaveBeenCalled();
	});

	it("ignores lifecycle IPC from untrusted renderer content", () => {
		const harness = createHarness();
		harness.setMainFrameUrl("https://example.com/");

		harness.emitIpc(SerakkiElectronApi.channels.requestClose);
		harness.emitIpc(SerakkiElectronApi.channels.forceClose);
		harness.emitIpc(SerakkiElectronApi.channels.closeReady);

		expect(harness.close).not.toHaveBeenCalled();
	});

	it("distinguishes renderer crash from an acknowledged clean close", () => {
		const harness = createHarness();
		harness.requestClose();

		harness.emitWebContents("render-process-gone");
		expect(harness.destroy).toHaveBeenCalledOnce();
		expect(harness.close).not.toHaveBeenCalled();
	});
});
