import { Context, type Effect } from "effect";

import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

export namespace EditorProjectDirectories {
	export interface Service {
		readonly dismissInvalidProjectFx?: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
		readonly openProjectDirectoryFx?: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
	}
}
/** Optional host actions; operation presence is their availability. */
export class EditorProjectDirectories extends Context.Service<
	EditorProjectDirectories,
	EditorProjectDirectories.Service
>()("EditorProjectDirectories") {}
