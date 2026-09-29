import type { ProjectDescriptor } from "~/project-authoring/schema/ProjectDescriptorSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

/** Canonical project-row commit excluding separately stored resource bodies. */
export interface ProjectCommit extends ProjectDescriptor {
	readonly previousRevision: number;
	readonly revision: number;
	readonly config: GameConfig;
}

/** One canonical editor project materialized from the editor repository. */
export interface Project extends ProjectDescriptor {
	readonly revision: number;
	readonly config: GameConfig;
	readonly resources: ReadonlyArray<ProjectResourceSchema.Type>;
}

export namespace Project {
	export type Resource = Project["resources"][number];
}
