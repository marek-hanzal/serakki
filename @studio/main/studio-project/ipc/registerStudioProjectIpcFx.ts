import { Effect, FileSystem } from "effect";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import { z } from "zod";

import { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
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
		readonly projectBackend: ProjectBackend;
		readonly trustedRenderer: TrustedRenderer;
	}
}

/** IPC retains only native directory and dialog flows; project data uses the HTTP backend. */
export const registerStudioProjectIpcFx = Effect.fn("registerStudioProjectIpcFx")(
	({ captureClientFn, projectBackend, trustedRenderer }: registerStudioProjectIpcFx.Props) =>
		Effect.sync(() => {
			if (registered) return;
			registered = true;
			const handleFn = <Value>(
				channel: string,
				runFx: (
					event: IpcMainInvokeEvent,
					candidate: unknown,
					client: NativeClientAdmission,
				) => Effect.Effect<
					Value,
					never,
					ChildProcessSpawner | FileSystem.FileSystem | ProjectBackend
				>,
			) =>
				ipcMain.handle(channel, (event, candidate) => {
					const client = captureClientFn(event.sender);
					return ElectronMainRuntime.runPromise(
						trustedRenderer
							.assertTrustedIpcSenderFx(event)
							.pipe(
								Effect.andThen(client.withActiveFx(Effect.void)),
								Effect.andThen(runFx(event, candidate, client)),
								Effect.provideService(ProjectBackend, projectBackend),
							),
					);
				});
			handleFn(
				SerakkiElectronApi.channels.studioProjectImportJsonDirectory,
				(event, _candidate, client) =>
					executeStudioProjectRepositoryFx("import-json-directory", (repository) =>
						readStudioWindowFx(event, "import-json-directory").pipe(
							Effect.flatMap((window) =>
								importStudioJsonDirectoryFx({
									client,
									repository,
									window,
								}),
							),
						),
					),
			);
			handleFn(
				SerakkiElectronApi.channels.studioProjectOpenDirectory,
				(_event, candidate) => {
					const root = z.string().min(1).safeParse(candidate);
					return executeStudioProjectRepositoryFx(
						"open-project-directory",
						(repository) =>
							root.success
								? openInvalidStudioProjectDirectoryFx({
										repository,
										root: root.data,
									})
								: Effect.fail(
										new ProjectRepositoryError({
											operation: "open-project-directory",
											message: "The Studio project request is invalid.",
											cause: root.error,
										}),
									),
					);
				},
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
