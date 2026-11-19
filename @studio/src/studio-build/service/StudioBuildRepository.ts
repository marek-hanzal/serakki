import type { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { Context, type Effect } from "effect";

import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Renderer capability for producing exact revision-pinned Studio artifacts. */
export class StudioBuildRepository extends Context.Service<
	StudioBuildRepository,
	StudioBuildRepository.Service
>()("StudioBuildRepository") {
	//
}

export namespace StudioBuildRepository {
	export interface Service {
		readonly saveBuildVersionFx: (props: {
			readonly projectId: string;
			readonly version: VersionPartsSchema.Type;
		}) => Effect.Effect<VersionPartsSchema.Type, ProjectRepositoryError, never>;
		readonly buildProjectFx: (props: {
			readonly projectId: string;
			/** Cache reuse requires this exact native Project publication. Explicit Build compiles disk. */
			readonly reuseCurrent?: boolean;
		}) => Effect.Effect<StudioProjectBuildSchema.Type, ProjectRepositoryError, never>;
	}
}
