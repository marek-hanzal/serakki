import * as NodeServices from "@effect/platform-node/NodeServices";
import { dialog, type BrowserWindow } from "electron";
import { Effect, type Semaphore } from "effect";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createEditorJsonExportDirectoryFx } from "./createEditorJsonExportDirectoryFx";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { withProjectLockFx } from "~/project-authoring/filesystem/fx/withProjectLockFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";

export namespace exportEditorJsonDirectoryFx {
	export interface Props {
		readonly client: NativeClientAdmission;
		readonly sourceTransfers: Semaphore.Semaphore;
		readonly projectId: string;
		readonly repository: OwnedEditorProjectRepository;
		readonly window: BrowserWindow;
	}

	export interface Success {
		readonly json: number;
		readonly resources: number;
		readonly revision: number;
		readonly root: string;
	}
}

/** Creates one directly re-openable JSON export without replacing an existing path. */
export const exportEditorJsonDirectoryFx = Effect.fn("exportEditorJsonDirectoryFx")(
	({
		client,
		projectId,
		repository,
		sourceTransfers,
		window,
	}: exportEditorJsonDirectoryFx.Props) =>
		Effect.gen(function* () {
			const selection = yield* Effect.tryPromise({
				try: () =>
					dialog.showOpenDialog(window, {
						title: "Choose where to create the Editor project export",
						buttonLabel: "Choose destination",
						properties: [
							"openDirectory",
							"createDirectory",
						],
					}),
				catch: (cause) => cause,
			});
			const selected = selection.filePaths[0];
			if (selection.canceled || selected === undefined) return null;
			return yield* client.withActiveFx(
				sourceTransfers.withPermits(1)(
					Effect.gen(function* () {
						const filesystemWrite = yield* createFilesystemWriteFx();
						yield* repository.awaitIdleFx;
						const [project, source] = yield* Effect.all([
							repository.readProjectFx(projectId),
							repository.readProjectRootFx(projectId),
						]);
						if (project === null || source === null)
							return yield* Effect.fail(
								new ProjectRepositoryError({
									operation: "export-json-directory",
									message: `Editor project ${projectId} does not exist.`,
								}),
							);
						const exported = yield* withProjectLockFx(
							filesystemWrite,
							source,
							createEditorJsonExportDirectoryFx({
								directoryName: encodeGameProjectFileStemFn(projectId),
								parent: selected,
								source,
							}),
						);
						return exported satisfies exportEditorJsonDirectoryFx.Success;
					}),
				),
			);
		}).pipe(
			Effect.provide(NodeServices.layer),
			Effect.mapError((cause) =>
				cause instanceof ProjectRepositoryError
					? cause
					: new ProjectRepositoryError({
							operation: "export-json-directory",
							message:
								cause instanceof Error
									? cause.message
									: "The Editor project folder could not be exported.",
							cause,
						}),
			),
		),
);
