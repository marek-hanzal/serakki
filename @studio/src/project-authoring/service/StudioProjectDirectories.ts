import { Context, type Effect } from "effect";

import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

export namespace StudioProjectDirectories {
	export interface Service {
		readonly dismissInvalidProjectFx?: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
	}
}
/** Backend catalog actions; physical source ownership remains in the repository. */
export class StudioProjectDirectories extends Context.Service<
	StudioProjectDirectories,
	StudioProjectDirectories.Service
>()("StudioProjectDirectories") {}
