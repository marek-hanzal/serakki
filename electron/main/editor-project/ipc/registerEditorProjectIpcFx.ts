import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import { Effect, FileSystem, type Semaphore } from "effect";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { z } from "zod";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { parseEditorProjectRequestFx } from "~/project-authoring/fx/parseEditorProjectRequestFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { exportEditorJsonDirectoryFx } from "../exportEditorJsonDirectoryFx";
import { importEditorJsonDirectoryFx } from "../importEditorJsonDirectoryFx";
import { openInvalidEditorProjectDirectoryFx } from "../openInvalidEditorProjectDirectoryFx";
import { saveEditorProjectBuildFx } from "../saveEditorProjectBuildFx";

const readBuildSchema = z
	.object({
		contentHash: z.string().regex(/^[a-f0-9]{64}$/),
		expectedRevision: z.number().int().nonnegative(),
		projectId: IdSchema,
	})
	.strict();
const readEditorWindowFx = (
	event: IpcMainInvokeEvent,
	operation: "export-json-directory" | "import-json-directory" | "save-project-build",
) =>
	Effect.sync(() => BrowserWindow.fromWebContents(event.sender)).pipe(
		Effect.flatMap((window) =>
			window === null
				? Effect.fail(
						new ProjectRepositoryError({
							operation,
							message: "The editor window is unavailable.",
						}),
					)
				: Effect.succeed(window),
		),
	);
let registered = false;
export namespace registerEditorProjectIpcFx {
	export interface Props {
		readonly diagnostics: DiagnosticLog;
		readonly trustedRenderer: TrustedRenderer;
		readonly ownership: EditorProjectServiceOwnership;
		readonly sourceTransfers: Semaphore.Semaphore;
	}
}

/** IPC retains only native directory and dialog flows; project data uses the HTTP backend. */
export const registerEditorProjectIpcFx = Effect.fn("registerEditorProjectIpcFx")(
	({
		diagnostics,
		trustedRenderer,
		ownership,
		sourceTransfers,
	}: registerEditorProjectIpcFx.Props) =>
		Effect.sync(() => {
			if (registered) return;
			registered = true;
			const handleFn = <Value>(
				channel: string,
				runFx: (
					event: IpcMainInvokeEvent,
					candidate: unknown,
				) => Effect.Effect<Value, never, ChildProcessSpawner | FileSystem.FileSystem>,
			) =>
				ipcMain.handle(channel, (event, candidate) =>
					ElectronMainRuntime.runPromise(
						trustedRenderer
							.assertTrustedIpcSenderFx(event)
							.pipe(Effect.andThen(runFx(event, candidate))),
					),
				);
			handleFn(SerakkiElectronApi.channels.editorProjectBuildSave, (event, candidate) =>
				executeEditorProjectRepositoryFx(
					"save-project-build",
					ownership,
					diagnostics,
					Effect.all({
						request: parseEditorProjectRequestFx(
							"save-project-build",
							readBuildSchema,
							candidate,
						),
						window: readEditorWindowFx(event, "save-project-build"),
					}),
					(repository, { request, window }) =>
						saveEditorProjectBuildFx({
							repository,
							request,
							window,
						}),
				),
			);
			handleFn(
				SerakkiElectronApi.channels.editorProjectExportJsonDirectory,
				(event, candidate) =>
					executeEditorProjectRepositoryFx(
						"export-json-directory",
						ownership,
						diagnostics,
						Effect.all({
							projectId: parseEditorProjectRequestFx(
								"export-json-directory",
								IdSchema,
								candidate,
							),
							window: readEditorWindowFx(event, "export-json-directory"),
						}),
						(repository, { projectId, window }) =>
							sourceTransfers.withPermits(1)(
								exportEditorJsonDirectoryFx({
									repository,
									projectId,
									window,
								}),
							),
					),
			);
			handleFn(SerakkiElectronApi.channels.editorProjectImportJsonDirectory, (event) =>
				executeEditorProjectRepositoryFx(
					"import-json-directory",
					ownership,
					diagnostics,
					readEditorWindowFx(event, "import-json-directory"),
					(repository, window) =>
						importEditorJsonDirectoryFx({
							repository,
							window,
						}),
				),
			);
			handleFn(SerakkiElectronApi.channels.editorProjectOpenDirectory, (_event, candidate) =>
				executeEditorProjectRepositoryFx(
					"open-project-directory",
					ownership,
					diagnostics,
					parseEditorProjectRequestFx(
						"open-project-directory",
						z.string().min(1),
						candidate,
					),
					(repository, root) =>
						openInvalidEditorProjectDirectoryFx({
							repository,
							root,
						}),
				),
			);
			const channels = [
				SerakkiElectronApi.channels.editorProjectBuildSave,
				SerakkiElectronApi.channels.editorProjectExportJsonDirectory,
				SerakkiElectronApi.channels.editorProjectImportJsonDirectory,
				SerakkiElectronApi.channels.editorProjectOpenDirectory,
			];
			app.once("will-quit", () => {
				for (const channel of channels) ipcMain.removeHandler(channel);
				registered = false;
			});
		}),
);
