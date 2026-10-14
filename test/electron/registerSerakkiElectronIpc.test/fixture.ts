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
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { readElectronHarness } from "./electron";
import { saveKey } from "./invokeArguments";

export { invokeArguments } from "./invokeArguments";

import { createFilesystemAppearancePreferencesFx } from "~electron/main/appearance/createFilesystemAppearancePreferencesFx";
import { createFilesystemCheatPreferencesFx } from "~electron/main/cheat/createFilesystemCheatPreferencesFx";
import { createFilesystemLauncherPreferencesFx } from "~electron/main/launcher/createFilesystemLauncherPreferencesFx";
import { registerSerakkiElectronIpcFx } from "~electron/main/registerSerakkiElectronIpcFx";
import { createSerakkiUserDataPathsFn } from "~/application-data/fn/createSerakkiUserDataPathsFn";
import { createFilesystemWindowPreferencesFx } from "~electron/main/window/createFilesystemWindowPreferencesFx";
import { createFilesystemSoundPreferencesFx } from "~electron/main/sound/createFilesystemSoundPreferencesFx";
import { createWindowModeControllerOwnershipFx } from "~electron/main/window/createWindowModeControllerOwnershipFx";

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

export const createRegisteredIpcHarness = async (
	editorProjectServiceOwnership: EditorProjectServiceOwnership = {
		type: "unavailable",
		message: "Editor storage is unavailable in this IPC harness.",
	},
) => {
	vi.clearAllMocks();
	electronHarness.handlers.clear();
	electronHarness.appListeners.clear();
	electronHarness.writeClipboardText.mockReset();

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
		isTrustedUrlFn: () => true,
		isTrustedIpcSenderFn: () => true,
		assertTrustedIpcSenderFx,
		registerWindowFx: () => Effect.void,
	};
	const writeDiagnostic = vi.fn();
	const writeApplicationLog = vi.fn();
	const openDiagnosticDirectory = vi.fn();

	const games = await Effect.runPromise(
		Effect.gen(function* () {
			const appearancePreferences = yield* createFilesystemAppearancePreferencesFx({
				root: userDataPaths.game.preferences,
			});
			const cheatPreferences = yield* createFilesystemCheatPreferencesFx({
				root: userDataPaths.game.preferences,
			});
			const launcherPreferences = yield* createFilesystemLauncherPreferencesFx({
				root: userDataPaths.game.preferences,
			});
			const windowPreferences = yield* createFilesystemWindowPreferencesFx({
				root: userDataPaths.game.preferences,
			});
			const soundPreferences = yield* createFilesystemSoundPreferencesFx({
				root: userDataPaths.game.preferences,
			});
			const windowModeControllerOwnership = yield* createWindowModeControllerOwnershipFx();
			yield* windowModeControllerOwnership.attachControllerFx(electronHarness.browserWindow, {
				requestModeFx: (mode) =>
					windowPreferences
						.writeModeFx(mode)
						.pipe(
							Effect.tap(() =>
								Effect.sync(() => electronHarness.requestWindowMode(mode)),
							),
						),
			});
			return yield* registerSerakkiElectronIpcFx({
				bundledGamesRoot: join(userDataPath, "bundled-games"),
				editorProjectServiceOwnership,
				trustedRenderer,
				appearancePreferences,
				cheatPreferences,
				launcherPreferences,
				soundPreferences,
				windowModeControllerOwnership,
				windowPreferences,
				diagnostics: {
					directoryPath: userDataPaths.diagnostics,
					writeFx: (record) => Effect.sync(() => writeDiagnostic(record)),
					writeEditorMcpFx: () => Effect.void,
					writeApplicationFx: (record) => Effect.sync(() => writeApplicationLog(record)),
					readLastGameFx: Effect.succeed(null),
					snapshotFx: Effect.succeed([]),
					openDirectoryFx: Effect.sync(openDiagnosticDirectory),
					closeFx: Effect.void,
				},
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
		games,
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
		preferredSystemLanguages: electronHarness.preferredSystemLanguages,
		requestWindowMode: electronHarness.requestWindowMode,
		saveKey,
		trustedEvent: createInvokeEvent("serakki://app/game/serakki"),
		untrustedEvent: createInvokeEvent("https://example.com/"),
		userDataPaths,
		writeDiagnostic,
		writeApplicationLog,
		writeClipboardText: electronHarness.writeClipboardText,
	};
};
