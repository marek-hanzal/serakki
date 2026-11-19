import type { IpcMainInvokeEvent } from "electron";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { ElectronMainError } from "~studio-electron/main/ElectronMainError";
import { registerSerakkiElectronIpcFx } from "~studio-electron/main/registerSerakkiElectronIpcFx";
import { createWindowModeControllerOwnershipFx } from "~studio-electron/main/window/createWindowModeControllerOwnershipFx";
import { createStudioUserDataPathsFn } from "~studio/application-data/fn/createStudioUserDataPathsFn";

const electron = vi.hoisted(() => {
	const handlers = new Map<string, (event: IpcMainInvokeEvent, value: unknown) => unknown>();
	const writeClipboardText = vi.fn(() => Promise.resolve());
	let willQuit: (() => void) | undefined;
	return {
		handlers,
		writeClipboardText,
		module: {
			app: {
				once: (_event: string, listenerFn: () => void) => {
					willQuit = listenerFn;
				},
			},
			BrowserWindow: {
				getAllWindows: () => [],
			},
			clipboard: {
				writeText: writeClipboardText,
			},
			dialog: {},
			ipcMain: {
				handle: (
					channel: string,
					listenerFn: (event: IpcMainInvokeEvent, value: unknown) => unknown,
				) => handlers.set(channel, listenerFn),
				removeHandler: (channel: string) => handlers.delete(channel),
			},
			powerMonitor: {
				on: vi.fn(),
				removeListener: vi.fn(),
			},
			screen: {},
			shell: {},
		},
		resetFn: () => {
			willQuit?.();
			willQuit = undefined;
			handlers.clear();
		},
	};
});

vi.mock("electron", () => electron.module);

afterEach(electron.resetFn);

it("authorizes Studio clipboard writes, waits for settlement and propagates rejection", async () => {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The synthetic trust guard uses event identity; it does not inspect native Electron fields.
	const trustedEvent = {} as IpcMainInvokeEvent;
	await Effect.runPromise(
		Effect.gen(function* () {
			yield* registerSerakkiElectronIpcFx({
				developerMode: false,
				captureClientFn: () => ({
					withActiveFx: (operation) => operation,
				}),
				trustedRenderer: {
					rendererUrl: "http://127.0.0.1:32310/",
					isTrustedUrlFn: () => true,
					isTrustedIpcSenderFn: (event) => event === trustedEvent,
					assertTrustedIpcSenderFx: (event) =>
						event === trustedEvent
							? Effect.void
							: Effect.fail(
									new ElectronMainError({
										operation: "authorize Studio test renderer",
										cause: "untrusted",
									}),
								),
					registerWindowFx: () => Effect.void,
				},
				windowModeControllerOwnership: yield* createWindowModeControllerOwnershipFx(),
				windowPreferences: {
					readModeFx: Effect.succeed("default"),
					writeModeFx: () => Effect.void,
				},
				diagnostics: {
					writeFx: () => Effect.void,
					writeApplicationFx: () => Effect.void,
					writeMcpFx: () => Effect.void,
					snapshotFx: Effect.succeed([]),
					openDirectoryFx: Effect.void,
					closeFx: Effect.void,
				},
				userDataPaths: createStudioUserDataPathsFn("/unused-studio-test-data"),
			});
		}),
	);
	const invokeFn = electron.handlers.get(SerakkiElectronApi.channels.clipboardWriteText);
	if (invokeFn === undefined) throw new Error("Missing Studio clipboard handler.");
	await expect(
		invokeFn(
			{
				...trustedEvent,
			},
			"clipboard text",
		),
	).rejects.toThrow("authorize Studio test renderer");
	expect(electron.writeClipboardText).not.toHaveBeenCalled();
	let rejectWriteFn!: (error: Error) => void;
	const write = new Promise<void>((_resolve, reject) => {
		rejectWriteFn = reject;
	});
	electron.writeClipboardText.mockReturnValueOnce(write);
	let settled = false;
	const result = Promise.resolve(invokeFn(trustedEvent, "clipboard text"));
	const rejection = expect(result).rejects.toThrow("Clipboard unavailable");
	void result.then(
		() => {
			settled = true;
		},
		() => {
			settled = true;
		},
	);
	await new Promise<void>((resolve) => setImmediate(resolve));
	expect(electron.writeClipboardText).toHaveBeenCalledExactlyOnceWith("clipboard text");
	expect(settled).toBe(false);
	rejectWriteFn(new Error("Clipboard unavailable"));
	await rejection;
});
