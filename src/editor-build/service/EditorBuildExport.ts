import { Context, type Effect } from "effect";

import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Exports already built bytes through the host; it never compiles or changes project state. */
export class EditorBuildExport extends Context.Service<
	EditorBuildExport,
	EditorBuildExport.Service
>()("EditorBuildExport") {}

export namespace EditorBuildExport {
	export interface Service {
		/** Cancellation returns false; the selected artifact is pinned by revision and content hash. */
		readonly saveArtifactFx: (
			artifact: EditorProjectBuildSchema.Type,
		) => Effect.Effect<boolean, ProjectRepositoryError>;
	}
}
