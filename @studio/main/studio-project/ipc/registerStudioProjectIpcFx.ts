import { Effect, FileSystem } from "effect";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import { z } from "zod";

import { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~studio-electron/main/ElectronMainRuntime";
import type { NativeClientAdmission } from "~studio-electron/main/security/NativeClientAdmission";
import type { TrustedRenderer } from "~studio-electron/main/security/TrustedRenderer";
import type { StudioDiagnosticLog } from "~studio/application-diagnostics/service/StudioDiagnosticLog";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { parseStudioProjectRequestFx } from "~studio/project-authoring/fx/parseStudioProjectRequestFx";
import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";
import { importStudioJsonDirectoryFx } from "../importStudioJsonDirectoryFx";
import { openInvalidStudioProjectDirectoryFx } from "../openInvalidStudioProjectDirectoryFx";

const readStudioWindowFx = (event: IpcMainInvokeEvent, operation: "import-json-directory") =>
	Effect.sync(() => BrowserWindow.fromWebContents(event.sender)).pipe(
		Effect.flatMap((window) =>
			window === null
				? Effect.fail(
						new ProjectRepositoryError({
							operation,
							message: "The Studio window is unavailable.",
						}),
					)
				: Effect.succeed(window),
		),
	);
let registered = false;
export namespace registerStudioProjectIpcFx {
	export interface Props {
		readonly captureClientFn: (sender: WebContents) => NativeClientAdmission;
		readonly diagnostics: StudioDiagnosticLog;
		readonly trustedRenderer: TrustedRenderer;
		readonly ownership: StudioProjectServiceOwnership;
	}
}

/** IPC retains only native directory and dialog flows; project data uses the HTTP backend. */
export const registerStudioProjectIpcFx = Effect.fn("registerStudioProjectIpcFx")(
	({
		captureClientFn,
		diagnostics,
		trustedRenderer,
		ownership,
	}: registerStudioProjectIpcFx.Props) =>
		Effect.sync(() => {
			if (registered) return;
			registered = true;
			const handleFn = <Value>(
				channel: string,
				runFx: (
					event: IpcMainInvokeEvent,
					candidate: unknown,
					client: NativeClientAdmission,
				) => Effect.Effect<Value, never, ChildProcessSpawner | FileSystem.FileSystem>,
			) =>
				ipcMain.handle(channel, (event, candidate) => {
					const client = captureClientFn(event.sender);
					return ElectronMainRuntime.runPromise(
						trustedRenderer
							.assertTrustedIpcSenderFx(event)
							.pipe(
								Effect.andThen(client.withActiveFx(Effect.void)),
								Effect.andThen(runFx(event, candidate, client)),
							),
					);
				});
			handleFn(
				SerakkiElectronApi.channels.studioProjectImportJsonDirectory,
				(event, _candidate, client) =>
					executeStudioProjectRepositoryFx(
						"import-json-directory",
						ownership,
						diagnostics,
						readStudioWindowFx(event, "import-json-directory"),
						(repository, window) =>
							importStudioJsonDirectoryFx({
								client,
								repository,
								window,
							}),
					),
			);
			handleFn(SerakkiElectronApi.channels.studioProjectOpenDirectory, (_event, candidate) =>
				executeStudioProjectRepositoryFx(
					"open-project-directory",
					ownership,
					diagnostics,
					parseStudioProjectRequestFx(
						"open-project-directory",
						z.string().min(1),
						candidate,
					),
					(repository, root) =>
						openInvalidStudioProjectDirectoryFx({
							repository,
							root,
						}),
				),
			);
			const channels = [
				SerakkiElectronApi.channels.studioProjectImportJsonDirectory,
				SerakkiElectronApi.channels.studioProjectOpenDirectory,
			];
			app.once("will-quit", () => {
				for (const channel of channels) ipcMain.removeHandler(channel);
				registered = false;
			});
		}),
);
