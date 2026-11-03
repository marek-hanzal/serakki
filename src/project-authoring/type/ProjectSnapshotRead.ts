import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

/** Native-only conditional read of an accepted repository publication; tokens never cross IPC. */
export type ProjectSnapshotRead =
	| {
			readonly status: "unchanged";
			readonly token: symbol;
	  }
	| {
			readonly status: "changed";
			readonly token: symbol;
			readonly project: ProjectPayloadSchema.Type;
			/** Canonical native directory captured with this accepted publication. */
			readonly root: string;
	  };
