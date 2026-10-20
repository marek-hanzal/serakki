import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { Context, type Effect } from "effect";

import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Renderer capability for producing exact revision-pinned Editor artifacts. */
export class EditorBuildRepository extends Context.Service<
	EditorBuildRepository,
	EditorBuildRepository.Service
>()("EditorBuildRepository") {
	//
}

export namespace EditorBuildRepository {
	export interface Service {
		readonly saveBuildVersionFx: (props: {
			readonly projectId: string;
			readonly version: VersionPartsSchema.Type;
		}) => Effect.Effect<VersionPartsSchema.Type, ProjectRepositoryError, never>;
		readonly buildProjectFx: (props: {
			readonly projectId: string;
			/** Cache reuse requires this exact native Project publication. Explicit Build compiles disk. */
			readonly reuseCurrent?: boolean;
		}) => Effect.Effect<EditorProjectBuildSchema.Type, ProjectRepositoryError, never>;
	}
}
