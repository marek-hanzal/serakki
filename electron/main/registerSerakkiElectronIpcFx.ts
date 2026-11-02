import type { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { PlatformOverlayDestinationSchema } from "~/platform-overlay/schema/PlatformOverlayDestinationSchema";
import {
	app,
	BrowserWindow,
	clipboard,
	dialog,
	ipcMain,
	powerMonitor,
	screen,
	shell,
	type IpcMainInvokeEvent,
	type WebContents,
} from "electron";
import { Effect } from "effect";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import type { FilesystemGameSaveFiles } from "~/game-persistence/service/FilesystemGameSaveFiles";
import type { SerakkiUserDataPaths } from "~/application-data/type/SerakkiUserDataPaths";
import type { TrustedRenderer } from "./security/TrustedRenderer";
import type { NativeClientAdmission } from "./security/NativeClientAdmission";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import { WindowModeSchema } from "../contract/window/WindowModeSchema";
import type { WindowPreferences } from "./window/createFilesystemWindowPreferencesFx";
import type { WindowModeControllerOwnership } from "./window/createWindowModeControllerOwnershipFx";
import { requestApplicationHardResetFx } from "./requestApplicationHardResetFx";
import { exportDiagnosticsBundleFx } from "./diagnostics/exportDiagnosticsBundleFx";
import { createSystemSimulationPauseFx } from "./createSystemSimulationPauseFx";
import type { PlatformIdentity } from "~/platform-identity/service/PlatformIdentity";

let registered = false;
const maxClipboardTextLength = 65_536;

export namespace registerSerakkiElectronIpcFx {
	export interface Props {
		readonly developerMode: boolean;
		readonly platformIdentity: PlatformIdentity;
		readonly platformOverlay: PlatformOverlay;
		readonly captureClientFn: (sender: WebContents) => NativeClientAdmission;
		readonly saves: FilesystemGameSaveFiles;
		readonly trustedRenderer: TrustedRenderer;
		readonly windowModeControllerOwnership: WindowModeControllerOwnership;
		readonly windowPreferences: WindowPreferences;
		readonly diagnostics: DiagnosticLog;
		readonly userDataPaths: SerakkiUserDataPaths;
	}
}

/** Registers the narrow Serakki Electron capabilities exposed through preload. */
export const registerSerakkiElectronIpcFx = Effect.fn("registerSerakkiElectronIpcFx")(
	({
		developerMode,
		platformIdentity,
		platformOverlay,
		captureClientFn,
		saves,
		trustedRenderer,
		windowModeControllerOwnership,
		windowPreferences,
		diagnostics,
		userDataPaths,
	}: registerSerakkiElectronIpcFx.Props) =>
		Effect.gen(function* () {
			if (registered) throw new Error("Serakki IPC is already registered.");
			registered = true;
			const simulationPause = yield* createSystemSimulationPauseFx(powerMonitor, (state) => {
				for (const window of BrowserWindow.getAllWindows()) {
					const { webContents } = window;
					if (
						!webContents.isDestroyed() &&
						trustedRenderer.isTrustedUrlFn(webContents.getURL())
					) {
						webContents.send(SerakkiElectronApi.channels.simulationPauseChanged, state);
						if (state.paused)
							webContents.send(SerakkiElectronApi.channels.systemPaused);
					}
				}
			});
			yield* Effect.sync(() => {
				const runAuthorizedFn = <Value, Error>(
					event: IpcMainInvokeEvent,
					operation: Effect.Effect<Value, Error, never>,
				) =>
					ElectronMainRuntime.runPromise(
						trustedRenderer
							.assertTrustedIpcSenderFx(event)
							.pipe(Effect.andThen(operation)),
					);

				ipcMain.handle(SerakkiElectronApi.channels.developerModeRead, (event) =>
					runAuthorizedFn(event, Effect.succeed(developerMode)),
				);
				ipcMain.handle(SerakkiElectronApi.channels.overlayRead, (event) =>
					runAuthorizedFn(event, platformOverlay.readFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.overlayOpen, (event, candidate) =>
					runAuthorizedFn(
						event,
						captureClientFn(event.sender).withActiveFx(
							Effect.try(() =>
								PlatformOverlayDestinationSchema.parse(candidate),
							).pipe(
								Effect.flatMap((destination) =>
									platformOverlay.openFx(destination),
								),
							),
						),
					),
				);
				ipcMain.handle(SerakkiElectronApi.channels.platformRead, (event) =>
					runAuthorizedFn(event, platformIdentity.readFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.simulationPauseRead, (event) =>
					runAuthorizedFn(event, Effect.sync(simulationPause.readFn)),
				);
				ipcMain.handle(SerakkiElectronApi.channels.clipboardWriteText, (event, candidate) =>
					runAuthorizedFn(
						event,
						Effect.tryPromise({
							try: async () => {
								if (
									typeof candidate !== "string" ||
									candidate.length > maxClipboardTextLength
								) {
									throw new Error("Clipboard text is invalid or too large.");
								}
								await clipboard.writeText(candidate);
							},
							catch: (cause) => cause,
						}),
					),
				);
				ipcMain.handle(SerakkiElectronApi.channels.diagnosticsOpenDirectory, (event) =>
					runAuthorizedFn(event, diagnostics.openDirectoryFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.diagnosticsExport, (event) => {
					const client = captureClientFn(event.sender);
					return runAuthorizedFn(
						event,
						Effect.gen(function* () {
							yield* client.withActiveFx(Effect.void);
							const window = BrowserWindow.fromWebContents(event.sender);
							if (window === null)
								return yield* Effect.fail(
									new Error("The diagnostics export window is unavailable."),
								);
							const display = screen.getDisplayMatching(window.getBounds());
							return yield* exportDiagnosticsBundleFx({
								client,
								diagnostics,
								display: {
									width: display.size.width,
									height: display.size.height,
									scaleFactor: display.scaleFactor,
								},
								saves,
								window,
							});
						}),
					);
				});
				ipcMain.handle(SerakkiElectronApi.channels.userDataHardReset, (event) =>
					runAuthorizedFn(
						event,
						captureClientFn(event.sender).withActiveFx(
							requestApplicationHardResetFx(userDataPaths.root),
						),
					),
				);
				ipcMain.handle(SerakkiElectronApi.channels.userDataOpenDirectory, (event) =>
					runAuthorizedFn(
						event,
						Effect.tryPromise({
							try: async () => {
								const error = await shell.openPath(userDataPaths.root);
								if (error !== "") throw new Error(error);
							},
							catch: (cause) => cause,
						}),
					),
				);
				ipcMain.handle(SerakkiElectronApi.channels.windowModeRead, (event) =>
					runAuthorizedFn(event, windowPreferences.readModeFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.windowModeWrite, (event, candidate) =>
					runAuthorizedFn(
						event,
						captureClientFn(event.sender).withActiveFx(
							Effect.gen(function* () {
								const mode = yield* Effect.try({
									try: () => WindowModeSchema.parse(candidate),
									catch: (cause) => cause,
								});
								const window = BrowserWindow.fromWebContents(event.sender);
								if (window === null) {
									return yield* Effect.fail(
										new Error(
											"The trusted renderer has no owning BrowserWindow.",
										),
									);
								}
								const controller =
									yield* windowModeControllerOwnership.readControllerFx(window);
								yield* controller.requestModeFx(mode);
							}),
						),
					),
				);

				ipcMain.handle(SerakkiElectronApi.channels.directorySelectImportFile, (event) =>
					runAuthorizedFn(
						event,
						Effect.gen(function* () {
							const window = BrowserWindow.fromWebContents(event.sender);
							if (window === null)
								return yield* Effect.fail(
									new Error("The game directory picker window is unavailable."),
								);
							const selection = yield* Effect.promise(() =>
								dialog.showOpenDialog(window, {
									properties: [
										"openDirectory",
									],
								}),
							);
							const sourcePath = selection.filePaths[0];
							return selection.canceled || sourcePath === undefined
								? null
								: sourcePath;
						}),
					),
				);

				const cleanupFn = () => {
					for (const channel of [
						SerakkiElectronApi.channels.developerModeRead,
						SerakkiElectronApi.channels.platformRead,
						SerakkiElectronApi.channels.overlayRead,
						SerakkiElectronApi.channels.overlayOpen,
						SerakkiElectronApi.channels.clipboardWriteText,
						SerakkiElectronApi.channels.directorySelectImportFile,
						SerakkiElectronApi.channels.diagnosticsOpenDirectory,
						SerakkiElectronApi.channels.diagnosticsExport,
						SerakkiElectronApi.channels.userDataOpenDirectory,
						SerakkiElectronApi.channels.userDataHardReset,
						SerakkiElectronApi.channels.windowModeRead,
						SerakkiElectronApi.channels.simulationPauseRead,
						SerakkiElectronApi.channels.windowModeWrite,
					]) {
						ipcMain.removeHandler(channel);
					}
					registered = false;
					ElectronMainRuntime.runSync(simulationPause.closeFx);
				};
				app.once("will-quit", cleanupFn);
			});
		}),
);
