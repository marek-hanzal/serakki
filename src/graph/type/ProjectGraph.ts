import type { Effect } from "effect";
import type { Project } from "~/project-authoring/type/Project";
import type { ProjectGraphSnapshot } from "~/graph/type/ProjectGraphSnapshot";

/** Accepts explicit project publications; no caller-owned data escapes into query readers. */
export interface ProjectGraph {
	readonly publishFx: (project: Project) => Effect.Effect<ProjectGraphSnapshot>;
}
