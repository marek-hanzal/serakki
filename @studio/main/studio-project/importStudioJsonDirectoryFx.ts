import { dialog, type BrowserWindow } from "electron";
import { Effect } from "effect";

import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import type { NativeClientAdmission } from "~studio-electron/main/security/NativeClientAdmission";

export namespace importStudioJsonDirectoryFx {
	export interface Props {
		readonly client: NativeClientAdmission;
		readonly repository: OwnedStudioProjectRepository;
		readonly window: BrowserWindow;
	}
}

/** Opens one valid Studio project folder directly in its selected filesystem location. */
export const importStudioJsonDirectoryFx = Effect.fn("importStudioJsonDirectoryFx")(
	({ client, repository, window }: importStudioJsonDirectoryFx.Props) =>
		Effect.gen(function* () {
			const selection = yield* Effect.tryPromise({
				try: () =>
					dialog.showOpenDialog(window, {
						title: "Open Studio project folder",
						buttonLabel: "Open",
						properties: [
							"openDirectory",
						],
					}),
				catch: (cause) => cause,
			});
			const root = selection.filePaths[0];
			if (selection.canceled || root === undefined) return null;

			const project = yield* client.withActiveFx(
				repository.openProjectFx({
					root,
				}),
			);
			return {
				projectId: project.projectId,
				title: project.title,
				version: project.version,
				createdAtMs: project.createdAtMs,
				updatedAtMs: project.updatedAtMs,
			} satisfies ProjectDescriptorSchema.Type;
		}).pipe(
			Effect.mapError((cause) =>
				cause instanceof ProjectRepositoryError
					? cause
					: new ProjectRepositoryError({
							operation: "import-json-directory",
							message:
								cause instanceof Error
									? cause.message
									: "The Studio project folder could not be opened.",
							cause,
						}),
			),
		),
);
