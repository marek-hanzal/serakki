import { Context, type Effect } from "effect";

import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Exports already built bytes through the host; it never compiles or changes project state. */
export class StudioBuildExport extends Context.Service<
	StudioBuildExport,
	StudioBuildExport.Service
>()("StudioBuildExport") {}

export namespace StudioBuildExport {
	export interface Service {
		/** Cancellation returns false; the selected artifact is pinned by revision and content hash. */
		readonly saveArtifactFx: (
			artifact: StudioProjectBuildSchema.Type,
		) => Effect.Effect<boolean, ProjectRepositoryError>;
	}
}
