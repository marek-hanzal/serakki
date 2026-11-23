import {
	app,
	BrowserWindow,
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
import type { TrustedRenderer } from "./security/TrustedRenderer";
import type { NativeClientAdmission } from "./security/NativeClientAdmission";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";
import type { FilesystemGameSaveFiles } from "~/game-persistence/service/FilesystemGameSaveFiles";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { WindowModeSchema } from "../contract/window/WindowModeSchema";
import type { WindowModeControllerOwnership } from "./window/createWindowModeControllerOwnershipFx";
import { exportDiagnosticsBundleFx } from "./diagnostics/exportDiagnosticsBundleFx";
import { createSystemSimulationPauseFx } from "./createSystemSimulationPauseFx";

let registered = false;

export namespace registerDesktopApplicationIpcFx {
	export interface Props {
		readonly developerMode: boolean;
		readonly captureClientFn: (sender: WebContents) => NativeClientAdmission;
		readonly trustedRenderer: TrustedRenderer;
		readonly windowModeControllerOwnership: WindowModeControllerOwnership;
		readonly diagnostics: Pick<DiagnosticLog, "openDirectoryFx" | "snapshotFx">;
		/** Player saves an export may include; without them it carries diagnostics only. */
		readonly saves?: Pick<FilesystemGameSaveFiles, "snapshotFx">;
		readonly userDataRoot: string;
	}
}

/**
 * Registers the trusted-renderer capabilities every Serakki desktop application speaks on these
 * channels: developer mode, system simulation pause, diagnostics, the data directory and window mode.
 */
export const registerDesktopApplicationIpcFx = Effect.fn("registerDesktopApplicationIpcFx")(
	({
		developerMode,
		captureClientFn,
		trustedRenderer,
		windowModeControllerOwnership,
		diagnostics,
		saves,
		userDataRoot,
	}: registerDesktopApplicationIpcFx.Props) =>
		Effect.gen(function* () {
			if (registered) throw new Error("Desktop application IPC is already registered.");
			registered = true;
			const simulationPause = yield* createSystemSimulationPauseFx(powerMonitor, (state) => {
				for (const window of BrowserWindow.getAllWindows()) {
					const { webContents } = window;
					if (
						!webContents.isDestroyed() &&
						trustedRenderer.isTrustedUrlFn(webContents.getURL())
					) {
						webContents.send(SerakkiElectronApi.channels.simulationPauseChanged, state);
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
				ipcMain.handle(SerakkiElectronApi.channels.diagnosticsOpenDirectory, (event) =>
					runAuthorizedFn(event, diagnostics.openDirectoryFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.diagnosticsExport, (event, candidate) => {
					const client = captureClientFn(event.sender);
					return runAuthorizedFn(
						event,
						Effect.gen(function* () {
							yield* client.withActiveFx(Effect.void);
							// The renderer names the open game; main admits only a save key before reading.
							const packageId =
								saves === undefined || candidate === null
									? null
									: yield* Effect.try({
											try: () => OpaqueIdSchema.parse(candidate),
											catch: (cause) => cause,
										});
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
								...(saves === undefined || packageId === null
									? {}
									: {
											game: {
												packageId,
												saves,
											},
										}),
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
								const error = await shell.openPath(userDataRoot);
								if (error !== "") throw new Error(error);
							},
							catch: (cause) => cause,
						}),
					),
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
						SerakkiElectronApi.channels.diagnosticsOpenDirectory,
						SerakkiElectronApi.channels.diagnosticsExport,
						SerakkiElectronApi.channels.userDataOpenDirectory,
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
