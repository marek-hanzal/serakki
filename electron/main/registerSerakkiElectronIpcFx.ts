import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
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
import { Effect, FileSystem } from "effect";
import { randomUUID } from "node:crypto";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import { createFilesystemGameDirectoryCatalogFx } from "./game-catalog/createFilesystemGameDirectoryCatalogFx";
import type { AppearancePreferences } from "./appearance/createFilesystemAppearancePreferencesFx";
import type { CheatPreferences } from "./cheat/createFilesystemCheatPreferencesFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import type { LauncherPreferences } from "./launcher/createFilesystemLauncherPreferencesFx";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";
import type { SerakkiUserDataPaths } from "~/application-data/fn/createSerakkiUserDataPathsFn";
import type { TrustedRenderer } from "./security/TrustedRenderer";
import { DiagnosticRecordSchema } from "../contract/diagnostics/DiagnosticRecord";
import { ApplicationLogRecordSchema } from "../contract/diagnostics/ApplicationLogRecord";
import { GameIncidentWriteSchema } from "../contract/incident/GameIncidentWrite";
import type { DiagnosticLog } from "./diagnostics/createDiagnosticLogFx";
import { writeLatestGameIncidentFx } from "./incident/writeLatestGameIncidentFx";
import { WindowModeSchema } from "../contract/window/WindowModeSchema";
import type { WindowPreferences } from "./window/createFilesystemWindowPreferencesFx";
import type { SoundPreferences } from "./sound/createFilesystemSoundPreferencesFx";
import { SoundVolumeSchema } from "../contract/sound/SoundVolumeSchema";
import { SoundChannelSchema } from "../contract/sound/SoundSettings";
import type { WindowModeControllerOwnership } from "./window/createWindowModeControllerOwnershipFx";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";
import { requestApplicationHardResetFx } from "./requestApplicationHardResetFx";
import { exportDiagnosticsBundleFx } from "./diagnostics/exportDiagnosticsBundleFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { createSystemTickClockFx } from "./createSystemTickClockFx";

let registered = false;
const maxClipboardTextLength = 65_536;

export namespace registerSerakkiElectronIpcFx {
	export interface Props {
		readonly bundledGamesRoot: string;
		readonly trustedRenderer: TrustedRenderer;
		readonly appearancePreferences: AppearancePreferences;
		readonly cheatPreferences: CheatPreferences;
		readonly launcherPreferences: LauncherPreferences;
		readonly soundPreferences: SoundPreferences;
		readonly windowModeControllerOwnership: WindowModeControllerOwnership;
		readonly windowPreferences: WindowPreferences;
		readonly diagnostics: DiagnosticLog;
		readonly userDataPaths: SerakkiUserDataPaths;
		readonly editorProjectServiceOwnership: EditorProjectServiceOwnership;
	}
}

/** Registers the narrow Serakki Electron capabilities exposed through preload. */
export const registerSerakkiElectronIpcFx = Effect.fn("registerSerakkiElectronIpcFx")(
	({
		bundledGamesRoot,
		trustedRenderer,
		appearancePreferences,
		cheatPreferences,
		launcherPreferences,
		soundPreferences,
		windowModeControllerOwnership,
		windowPreferences,
		diagnostics,
		userDataPaths,
		editorProjectServiceOwnership,
	}: registerSerakkiElectronIpcFx.Props) =>
		Effect.gen(function* () {
			if (registered) throw new Error("Serakki IPC is already registered.");
			registered = true;
			const fileSystem = yield* FileSystem.FileSystem;
			const tickClock = yield* createSystemTickClockFx(powerMonitor, () => {
				for (const window of BrowserWindow.getAllWindows()) {
					const { webContents } = window;
					if (
						!webContents.isDestroyed() &&
						trustedRenderer.isTrustedUrlFn(webContents.getURL())
					)
						webContents.send(SerakkiElectronApi.channels.systemPaused);
				}
			});
			const games = yield* createFilesystemGameDirectoryCatalogFx({
				runtime: SerakkiBuild.SERAKKI_MODE,
				bundledRoot: bundledGamesRoot,
				userRoot: userDataPaths.game.games,
			});
			const saves = yield* createFilesystemGameSaveFilesFx({
				root: userDataPaths.game.saves,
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

				ipcMain.handle(SerakkiElectronApi.channels.tickTimeRead, (event) =>
					runAuthorizedFn(event, tickClock.readTimeFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.appearanceAccentRead, (event) =>
					runAuthorizedFn(event, appearancePreferences.readAccentFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.appearanceAccentWrite, (event, accent) =>
					runAuthorizedFn(event, appearancePreferences.writeAccentFx(accent)),
				);
				ipcMain.handle(SerakkiElectronApi.channels.cheatAvailabilityRead, (event) =>
					runAuthorizedFn(event, cheatPreferences.readAvailableFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.soundRead, (event) =>
					runAuthorizedFn(event, soundPreferences.readFx),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.soundWrite,
					(event, channel, candidate) =>
						runAuthorizedFn(
							event,
							Effect.try({
								try: () => ({
									channel: SoundChannelSchema.parse(channel),
									volume: SoundVolumeSchema.parse(candidate),
								}),
								catch: (cause) => cause,
							}).pipe(
								Effect.flatMap(({ channel: parsedChannel, volume }) =>
									soundPreferences.writeFx(parsedChannel, volume),
								),
							),
						),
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
				ipcMain.handle(
					SerakkiElectronApi.channels.cheatAvailabilityWrite,
					(event, available) =>
						runAuthorizedFn(event, cheatPreferences.writeAvailableFx(available)),
				);
				ipcMain.handle(SerakkiElectronApi.channels.launcherLastPackageIdRead, (event) =>
					runAuthorizedFn(event, launcherPreferences.readLastPackageIdFx),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.localizationPreferredLanguagesRead,
					(event) =>
						runAuthorizedFn(
							event,
							Effect.sync(() => app.getPreferredSystemLanguages()),
						),
				);
				ipcMain.handle(SerakkiElectronApi.channels.diagnosticsWrite, (event, record) =>
					runAuthorizedFn(
						event,
						Effect.sync(() => DiagnosticRecordSchema.parse(record)).pipe(
							Effect.flatMap(diagnostics.writeFx),
						),
					),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.diagnosticsWriteApplication,
					(event, record) =>
						runAuthorizedFn(
							event,
							Effect.sync(() => ApplicationLogRecordSchema.parse(record)).pipe(
								Effect.flatMap(diagnostics.writeApplicationFx),
							),
						),
				);
				ipcMain.handle(SerakkiElectronApi.channels.diagnosticsOpenDirectory, (event) =>
					runAuthorizedFn(event, diagnostics.openDirectoryFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.diagnosticsExport, (event) =>
					runAuthorizedFn(
						event,
						Effect.gen(function* () {
							const window = BrowserWindow.fromWebContents(event.sender);
							if (window === null)
								return yield* Effect.fail(
									new Error("The diagnostics export window is unavailable."),
								);
							const display = screen.getDisplayMatching(window.getBounds());
							return yield* exportDiagnosticsBundleFx({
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
					),
				);
				ipcMain.handle(SerakkiElectronApi.channels.incidentWrite, (event, candidate) =>
					runAuthorizedFn(
						event,
						Effect.sync(() => GameIncidentWriteSchema.parse(candidate)).pipe(
							Effect.flatMap((incident) =>
								writeLatestGameIncidentFx({
									incidentsRoot: userDataPaths.game.incidents,
									incident,
								}).pipe(Effect.provideService(FileSystem.FileSystem, fileSystem)),
							),
						),
					),
				);
				ipcMain.handle(SerakkiElectronApi.channels.userDataHardReset, (event) =>
					runAuthorizedFn(event, requestApplicationHardResetFx),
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
				ipcMain.handle(
					SerakkiElectronApi.channels.launcherLastPackageIdWrite,
					(event, packageId) =>
						runAuthorizedFn(event, launcherPreferences.writeLastPackageIdFx(packageId)),
				);
				ipcMain.handle(SerakkiElectronApi.channels.windowModeRead, (event) =>
					runAuthorizedFn(event, windowPreferences.readModeFx),
				);
				ipcMain.handle(SerakkiElectronApi.channels.windowModeWrite, (event, candidate) =>
					runAuthorizedFn(
						event,
						Effect.gen(function* () {
							const mode = yield* Effect.try({
								try: () => WindowModeSchema.parse(candidate),
								catch: (cause) => cause,
							});
							const window = BrowserWindow.fromWebContents(event.sender);
							if (window === null) {
								return yield* Effect.fail(
									new Error("The trusted renderer has no owning BrowserWindow."),
								);
							}
							const controller =
								yield* windowModeControllerOwnership.readControllerFx(window);
							yield* controller.requestModeFx(mode);
						}),
					),
				);

				ipcMain.handle(SerakkiElectronApi.channels.directoryList, (event) =>
					runAuthorizedFn(event, games.listFx),
				);
				// Pins belong to one renderer generation, including acquisition before a crash.
				const leaseConsumers = new WeakMap<
					WebContents,
					{
						readonly id: string;
						closed: boolean;
					}
				>();
				ipcMain.handle(SerakkiElectronApi.channels.directoryRead, (event, candidate) =>
					runAuthorizedFn(
						event,
						Effect.gen(function* () {
							const packageId = yield* Effect.try({
								try: () => IdSchema.parse(candidate),
								catch: (cause) => cause,
							});
							let consumer = leaseConsumers.get(event.sender);
							if (consumer === undefined) {
								consumer = {
									id: randomUUID(),
									closed: false,
								};
								leaseConsumers.set(event.sender, consumer);
								const registeredConsumer = consumer;
								const releaseConsumerFn = () => {
									registeredConsumer.closed = true;
									leaseConsumers.delete(event.sender);
									event.sender.removeListener("destroyed", releaseConsumerFn);
									event.sender.removeListener(
										"render-process-gone",
										releaseConsumerFn,
									);
									void ElectronMainRuntime.runPromise(
										games.releaseConsumerFx(registeredConsumer.id),
									).catch((cause) =>
										console.warn(
											"Serakki could not release closed renderer installations.",
											cause,
										),
									);
								};
								event.sender.once("destroyed", releaseConsumerFn);
								event.sender.once("render-process-gone", releaseConsumerFn);
							}
							const files = yield* games.readFx(packageId, consumer.id);
							if (consumer.closed || event.sender.isDestroyed()) {
								yield* games.releaseConsumerFx(consumer.id);
								return yield* Effect.fail(
									new Error(
										"The installation consumer closed during acquisition.",
									),
								);
							}
							return files;
						}),
					),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.directoryReleaseResources,
					(event, candidate) =>
						runAuthorizedFn(
							event,
							Effect.try({
								try: () => z.array(z.uuid()).max(256).parse(candidate),
								catch: (cause) => cause,
							}).pipe(
								Effect.flatMap((leaseIds) =>
									games.releaseResourcesFx(
										leaseConsumers.get(event.sender)?.id ?? "",
										leaseIds,
									),
								),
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
				ipcMain.handle(SerakkiElectronApi.channels.directoryImport, (event, candidate) =>
					runAuthorizedFn(
						event,
						Effect.gen(function* () {
							const sourcePath = yield* Effect.try({
								try: () => z.string().min(1).parse(candidate),
								catch: (cause) => cause,
							});
							return yield* games.importFx(sourcePath);
						}),
					),
				);

				ipcMain.handle(
					SerakkiElectronApi.channels.directoryInstallEditorBuild,
					(event, candidate) =>
						runAuthorizedFn(
							event,
							Effect.gen(function* () {
								if (editorProjectServiceOwnership.type !== "ready")
									return yield* Effect.fail(
										new Error(editorProjectServiceOwnership.message),
									);
								const request = z
									.object({
										packageId: IdSchema,
										expectedRevision: z.number().int().nonnegative(),
										contentHash: z.string().regex(/^[a-f0-9]{64}$/),
									})
									.strict()
									.parse(candidate);
								return yield* editorProjectServiceOwnership.repository.withProjectBuildPathFx(
									{
										projectId: request.packageId,
										expectedRevision: request.expectedRevision,
										contentHash: request.contentHash,
										requireCurrentProject: true,
									},
									games.importFx,
								);
							}),
						),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.directoryRemove,
					(event, packageId: string) => runAuthorizedFn(event, games.removeFx(packageId)),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.saveRead,
					(event, key: SerakkiElectronApi.SaveKey, slot?: GameSaveSlotSchema.Type) =>
						runAuthorizedFn(event, saves.readFx(key, slot)),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.saveWrite,
					(
						event,
						key: SerakkiElectronApi.SaveKey,
						bytes: Uint8Array,
						slot?: "current" | "manual",
					) => runAuthorizedFn(event, saves.writeFx(key, bytes, slot)),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.saveClear,
					(event, key: SerakkiElectronApi.SaveKey) =>
						runAuthorizedFn(event, saves.clearFx(key)),
				);

				ipcMain.handle(
					SerakkiElectronApi.channels.saveList,
					(event, key: SerakkiElectronApi.SaveKey) =>
						runAuthorizedFn(event, saves.listFx(key)),
				);
				ipcMain.handle(
					SerakkiElectronApi.channels.saveRestore,
					(event, key: SerakkiElectronApi.SaveKey, bytes: Uint8Array) =>
						runAuthorizedFn(event, saves.restoreFx(key, bytes)),
				);
				const cleanupFn = () => {
					for (const channel of [
						SerakkiElectronApi.channels.appearanceAccentRead,
						SerakkiElectronApi.channels.appearanceAccentWrite,
						SerakkiElectronApi.channels.cheatAvailabilityRead,
						SerakkiElectronApi.channels.cheatAvailabilityWrite,
						SerakkiElectronApi.channels.soundRead,
						SerakkiElectronApi.channels.soundWrite,
						SerakkiElectronApi.channels.clipboardWriteText,
						SerakkiElectronApi.channels.launcherLastPackageIdRead,
						SerakkiElectronApi.channels.launcherLastPackageIdWrite,
						SerakkiElectronApi.channels.localizationPreferredLanguagesRead,
						SerakkiElectronApi.channels.directoryList,
						SerakkiElectronApi.channels.directoryRead,
						SerakkiElectronApi.channels.directoryReleaseResources,
						SerakkiElectronApi.channels.directorySelectImportFile,
						SerakkiElectronApi.channels.directoryImport,
						SerakkiElectronApi.channels.directoryInstallEditorBuild,
						SerakkiElectronApi.channels.directoryRemove,
						SerakkiElectronApi.channels.saveRead,
						SerakkiElectronApi.channels.saveWrite,
						SerakkiElectronApi.channels.saveClear,
						SerakkiElectronApi.channels.saveList,
						SerakkiElectronApi.channels.saveRestore,
						SerakkiElectronApi.channels.diagnosticsWrite,
						SerakkiElectronApi.channels.diagnosticsWriteApplication,
						SerakkiElectronApi.channels.diagnosticsOpenDirectory,
						SerakkiElectronApi.channels.diagnosticsExport,
						SerakkiElectronApi.channels.incidentWrite,
						SerakkiElectronApi.channels.userDataOpenDirectory,
						SerakkiElectronApi.channels.userDataHardReset,
						SerakkiElectronApi.channels.windowModeRead,
						SerakkiElectronApi.channels.tickTimeRead,
						SerakkiElectronApi.channels.windowModeWrite,
					]) {
						ipcMain.removeHandler(channel);
					}
					registered = false;
					ElectronMainRuntime.runSync(tickClock.closeFx);
					return ElectronMainRuntime.runPromise(games.closeFx).catch((cause) =>
						console.warn("Serakki installation maintenance could not close.", cause),
					);
				};
				app.once("will-quit", cleanupFn);
			});
			return games;
		}),
);
