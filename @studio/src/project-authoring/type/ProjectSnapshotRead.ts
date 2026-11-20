import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

/** Conditional native read of an accepted repository publication. */
export type ProjectSnapshotRead =
	| {
			readonly status: "unchanged";
			readonly token: symbol;
	  }
	| {
			readonly status: "changed";
			readonly token: symbol;
			readonly project: ProjectPayloadSchema.Type;
			readonly authoringToken: string;
			/** Canonical native directory captured with this accepted publication. */
			readonly root: string;
	  };
