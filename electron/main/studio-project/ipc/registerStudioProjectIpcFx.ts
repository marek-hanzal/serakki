import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import { Effect, FileSystem, type Semaphore } from "effect";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { z } from "zod";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { parseStudioProjectRequestFx } from "~/project-authoring/fx/parseStudioProjectRequestFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import { exportStudioJsonDirectoryFx } from "../exportStudioJsonDirectoryFx";
import { importStudioJsonDirectoryFx } from "../importStudioJsonDirectoryFx";
import { openInvalidStudioProjectDirectoryFx } from "../openInvalidStudioProjectDirectoryFx";
import { saveStudioProjectBuildFx } from "../saveStudioProjectBuildFx";

const readBuildSchema = z
	.object({
		contentHash: z.string().regex(/^[a-f0-9]{64}$/),
		expectedRevision: z.number().int().nonnegative(),
		projectId: IdSchema,
	})
	.strict();
const readStudioWindowFx = (
	event: IpcMainInvokeEvent,
	operation: "export-json-directory" | "import-json-directory" | "save-project-build",
) =>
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
		readonly diagnostics: DiagnosticLog;
		readonly trustedRenderer: TrustedRenderer;
		readonly ownership: StudioProjectServiceOwnership;
		readonly sourceTransfers: Semaphore.Semaphore;
	}
}

/** IPC retains only native directory and dialog flows; project data uses the HTTP backend. */
export const registerStudioProjectIpcFx = Effect.fn("registerStudioProjectIpcFx")(
	({
		captureClientFn,
		diagnostics,
		trustedRenderer,
		ownership,
		sourceTransfers,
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
				SerakkiElectronApi.channels.studioProjectBuildSave,
				(event, candidate, client) =>
					executeStudioProjectRepositoryFx(
						"save-project-build",
						ownership,
						diagnostics,
						Effect.all({
							request: parseStudioProjectRequestFx(
								"save-project-build",
								readBuildSchema,
								candidate,
							),
							window: readStudioWindowFx(event, "save-project-build"),
						}),
						(repository, { request, window }) =>
							saveStudioProjectBuildFx({
								client,
								repository,
								request,
								window,
							}),
					),
			);
			handleFn(
				SerakkiElectronApi.channels.studioProjectExportJsonDirectory,
				(event, candidate, client) =>
					executeStudioProjectRepositoryFx(
						"export-json-directory",
						ownership,
						diagnostics,
						Effect.all({
							projectId: parseStudioProjectRequestFx(
								"export-json-directory",
								IdSchema,
								candidate,
							),
							window: readStudioWindowFx(event, "export-json-directory"),
						}),
						(repository, { projectId, window }) =>
							exportStudioJsonDirectoryFx({
								client,
								sourceTransfers,
								repository,
								projectId,
								window,
							}),
					),
			);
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
				SerakkiElectronApi.channels.studioProjectBuildSave,
				SerakkiElectronApi.channels.studioProjectExportJsonDirectory,
				SerakkiElectronApi.channels.studioProjectImportJsonDirectory,
				SerakkiElectronApi.channels.studioProjectOpenDirectory,
			];
			app.once("will-quit", () => {
				for (const channel of channels) ipcMain.removeHandler(channel);
				registered = false;
			});
		}),
);
