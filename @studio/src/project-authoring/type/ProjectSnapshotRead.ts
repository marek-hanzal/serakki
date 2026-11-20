import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

/** Detached native read of an accepted repository publication. */
export interface ProjectSnapshotRead {
	readonly project: ProjectPayloadSchema.Type;
	readonly authoringToken: string;
	/** Canonical native directory captured with this accepted publication. */
	readonly root: string;
}
