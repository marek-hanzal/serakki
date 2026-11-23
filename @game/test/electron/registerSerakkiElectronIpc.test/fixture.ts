import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { EventEmitter } from "node:events";
import { join } from "node:path";
import type { IpcMainInvokeEvent, WebContents, WebFrameMain } from "electron";
import { Effect } from "effect";
import { vi } from "vitest";
import { ElectronMainError } from "~electron/main/ElectronMainError";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";
import { readElectronHarness } from "./electron";
import { registerDesktopApplicationIpcFx } from "~electron/main/registerDesktopApplicationIpcFx";
import { registerSerakkiElectronIpcFx } from "~electron/main/registerSerakkiElectronIpcFx";
import { createSerakkiUserDataPathsFn } from "~/data/fn/createSerakkiUserDataPathsFn";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";
import type { FilesystemGameSaveFiles } from "~/game-persistence/service/FilesystemGameSaveFiles";
import { createWindowModeControllerOwnershipFx } from "~electron/main/window/createWindowModeControllerOwnershipFx";

export { invokeArguments } from "./invokeArguments";

const electronHarness = readElectronHarness();

const createInvokeEvent = (url: string): IpcMainInvokeEvent => {
	const mainFrame = {
		url,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The IPC test needs frame URL and identity without constructing a native Electron frame.
	} as WebFrameMain;
	const sender = Object.assign(new EventEmitter(), {
		id: 17,
		isDestroyed: () => false,
		mainFrame,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The synthetic sender supplies only the fields consumed by the IPC trust guard.
	}) as unknown as WebContents;
	return {
		sender,
		senderFrame: mainFrame,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Native IPC events cannot be instantiated headlessly; this fixture provides the consumed sender fields.
	} as IpcMainInvokeEvent;
};

const disposers: Array<() => Promise<void>> = [];

export const cleanupRegisteredIpcHarnesses = async () => {
	for (const dispose of disposers.splice(0)) await dispose();
};

export const createRegisteredIpcHarness = async () => {
	vi.clearAllMocks();
	electronHarness.handlers.clear();
	electronHarness.appListeners.clear();

	const userDataPath = await mkdtemp(join(tmpdir(), "serakki-ipc-"));
	electronHarness.userDataPath.value = userDataPath;
	const userDataPaths = createSerakkiUserDataPathsFn(join(userDataPath, ".serakki"));
	const assertTrustedIpcSenderFx = vi.fn((event: IpcMainInvokeEvent) =>
		event.senderFrame?.url.startsWith("serakki://app/")
			? Effect.void
			: Effect.fail(
					new ElectronMainError({
						operation: "authorize test renderer",
						cause: event.senderFrame?.url,
					}),
				),
	);
	const trustedRenderer: TrustedRenderer = {
		rendererUrl: "http://127.0.0.1:32310/",
		isTrustedUrlFn: () => true,
		isTrustedIpcSenderFn: () => true,
		assertTrustedIpcSenderFx,
		registerWindowFx: () => Effect.void,
	};
	const openDiagnosticDirectory = vi.fn();
	const savesSnapshot = vi.fn<FilesystemGameSaveFiles["snapshotFx"]>();

	await Effect.runPromise(
		Effect.gen(function* () {
			const windowModeControllerOwnership = yield* createWindowModeControllerOwnershipFx();
			yield* windowModeControllerOwnership.attachControllerFx(electronHarness.browserWindow, {
				requestModeFx: (mode) => Effect.sync(() => electronHarness.requestWindowMode(mode)),
			});
			const captureClientFn = (): NativeClientAdmission => ({
				withActiveFx: (operation) => operation,
			});
			yield* registerDesktopApplicationIpcFx({
				developerMode: false,
				captureClientFn,
				trustedRenderer,
				windowModeControllerOwnership,
				diagnostics: {
					snapshotFx: Effect.succeed([]),
					openDirectoryFx: Effect.sync(openDiagnosticDirectory),
				},
				saves: yield* createFilesystemGameSaveFilesFx({
					root: userDataPaths.game.saves,
				}).pipe(
					Effect.map((saves) => {
						savesSnapshot.mockImplementation(saves.snapshotFx);
						return {
							...saves,
							snapshotFx: savesSnapshot,
						};
					}),
				),
				userDataRoot: userDataPaths.root,
			});
			return yield* registerSerakkiElectronIpcFx({
				captureClientFn,
				trustedRenderer,
				userDataPaths,
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	let disposed = false;
	const dispose = async () => {
		if (disposed) return;
		disposed = true;
		await electronHarness.appListeners.get("will-quit")?.();
		await rm(userDataPath, {
			recursive: true,
			force: true,
		});
	};
	disposers.push(dispose);

	return {
		assertTrustedIpcSenderFx,
		relaunch: electronHarness.relaunch,
		exit: electronHarness.exit,
		dispose,
		handlers: electronHarness.handlers,
		invoke: (channel: string, event: IpcMainInvokeEvent, ...args: ReadonlyArray<unknown>) => {
			const handler = electronHarness.handlers.get(channel);
			if (handler === undefined) throw new Error(`Missing ${channel} handler.`);
			return handler(event, ...args);
		},
		openDiagnosticDirectory,
		openPath: electronHarness.openPath,
		savesSnapshot,
		showSaveDialog: electronHarness.showSaveDialog,
		preferredSystemLanguages: electronHarness.preferredSystemLanguages,
		requestWindowMode: electronHarness.requestWindowMode,
		trustedEvent: createInvokeEvent("serakki://app/game/serakki"),
		untrustedEvent: createInvokeEvent("https://example.com/"),
		userDataPath,
		userDataPaths,
	};
};
