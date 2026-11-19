import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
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
			readonly notes?: readonly NoteSchema.Type[];
			/** Canonical native directory captured with this accepted publication. */
			readonly root: string;
	  };
