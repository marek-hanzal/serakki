import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { Effect } from "effect";

import type { ProjectGraphSnapshot } from "~studio/graph/type/ProjectGraphSnapshot";

/** Accepts explicit project publications; no caller-owned data escapes into query readers. */
export interface ProjectGraph {
	readonly publishFx: (project: ProjectPayloadSchema.Type) => Effect.Effect<ProjectGraphSnapshot>;
}
