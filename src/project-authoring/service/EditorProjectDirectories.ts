import { Context, type Effect } from "effect";

import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

export namespace EditorProjectDirectories {
	export interface Service {
		readonly dismissInvalidProjectFx?: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
	}
}
/** Backend catalog actions; physical source ownership remains in the repository. */
export class EditorProjectDirectories extends Context.Service<
	EditorProjectDirectories,
	EditorProjectDirectories.Service
>()("EditorProjectDirectories") {}
