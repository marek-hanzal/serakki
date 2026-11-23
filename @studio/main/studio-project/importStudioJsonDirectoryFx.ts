import { dialog, type BrowserWindow } from "electron";
import { Effect } from "effect";

import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";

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

			return readProjectDescriptorFn(
				yield* client.withActiveFx(
					repository.openProjectFx({
						root,
					}),
				),
			);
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
