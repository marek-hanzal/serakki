import { Effect } from "effect";
import {
	app,
	BrowserWindow,
	clipboard,
	ipcMain,
	powerMonitor,
	screen,
	shell,
	type IpcMainInvokeEvent,
	type WebContents,
} from "electron";
import type { StudioUserDataPaths } from "~studio/application-data/type/StudioUserDataPaths";
import type { StudioDiagnosticLog } from "~studio/application-diagnostics/service/StudioDiagnosticLog";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import { WindowModeSchema } from "../contract/window/WindowModeSchema";
import { createSystemSimulationPauseFx } from "./createSystemSimulationPauseFx";
import { exportDiagnosticsBundleFx } from "./diagnostics/exportDiagnosticsBundleFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import type { NativeClientAdmission } from "./security/NativeClientAdmission";
import type { TrustedRenderer } from "./security/TrustedRenderer";
import type { WindowPreferences } from "./window/createFilesystemWindowPreferencesFx";
import type { WindowModeControllerOwnership } from "./window/createWindowModeControllerOwnershipFx";

let registered = false;
const maxClipboardTextLength = 65_536;

export namespace registerSerakkiElectronIpcFx {
	export interface Props {
		readonly developerMode: boolean;
		readonly captureClientFn: (sender: WebContents) => NativeClientAdmission;
		readonly trustedRenderer: TrustedRenderer;
		readonly windowModeControllerOwnership: WindowModeControllerOwnership;
		readonly windowPreferences: WindowPreferences;
		readonly diagnostics: StudioDiagnosticLog;
		readonly userDataPaths: StudioUserDataPaths;
	}
}

/** Registers the narrow Serakki Electron capabilities exposed through preload. */
export const registerSerakkiElectronIpcFx = Effect.fn("registerSerakkiElectronIpcFx")(
	({
		developerMode,
		captureClientFn,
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
								window,
							});
						}),
					);
				});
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

				const cleanupFn = () => {
					for (const channel of [
						SerakkiElectronApi.channels.developerModeRead,
						SerakkiElectronApi.channels.clipboardWriteText,
						SerakkiElectronApi.channels.diagnosticsOpenDirectory,
						SerakkiElectronApi.channels.diagnosticsExport,
						SerakkiElectronApi.channels.userDataOpenDirectory,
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
