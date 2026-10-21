import * as NodeServices from "@effect/platform-node/NodeServices";
import { dialog, type BrowserWindow } from "electron";
import { Effect, type Semaphore } from "effect";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createStudioJsonExportDirectoryFx } from "./createStudioJsonExportDirectoryFx";
import type { OwnedStudioProjectRepository } from "~/project-authoring/type/OwnedStudioProjectRepository";
import { withProjectLockFx } from "~/project-authoring/fx/withProjectLockFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";

export namespace exportStudioJsonDirectoryFx {
	export interface Props {
		readonly client: NativeClientAdmission;
		readonly sourceTransfers: Semaphore.Semaphore;
		readonly projectId: string;
		readonly repository: OwnedStudioProjectRepository;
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
export const exportStudioJsonDirectoryFx = Effect.fn("exportStudioJsonDirectoryFx")(
	({
		client,
		projectId,
		repository,
		sourceTransfers,
		window,
	}: exportStudioJsonDirectoryFx.Props) =>
		Effect.gen(function* () {
			const selection = yield* Effect.tryPromise({
				try: () =>
					dialog.showOpenDialog(window, {
						title: "Choose where to create the Studio project export",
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
									message: `Studio project ${projectId} does not exist.`,
								}),
							);
						const exported = yield* withProjectLockFx(
							filesystemWrite,
							source,
							createStudioJsonExportDirectoryFx({
								directoryName: encodeGameProjectFileStemFn(projectId),
								parent: selected,
								source,
							}),
						);
						return exported satisfies exportStudioJsonDirectoryFx.Success;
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
									: "The Studio project folder could not be exported.",
							cause,
						}),
			),
		),
);
