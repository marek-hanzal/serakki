import { shell } from "electron";
import { Effect } from "effect";

import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Opens only an exact project root currently blocked by complete repository validation. */
export const openInvalidStudioProjectDirectoryFx = Effect.fn("openInvalidStudioProjectDirectoryFx")(
	function* ({
		repository,
		root,
	}: {
		readonly repository: OwnedStudioProjectRepository;
		readonly root: string;
	}) {
		const candidate = (yield* repository.listProjectsFx).find(
			(project) => project.type === "invalid" && project.root === root,
		);
		if (candidate === undefined || candidate.type !== "invalid")
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation: "open-project-directory",
					message: "The Studio project folder is not a currently blocked project.",
				}),
			);
		yield* Effect.tryPromise({
			try: async () => {
				const error = await shell.openPath(candidate.root);
				if (error !== "") throw new Error(error);
			},
			catch: (cause) =>
				new ProjectRepositoryError({
					operation: "open-project-directory",
					message: "The invalid Studio project folder could not be opened.",
					cause,
				}),
		});
	},
);
