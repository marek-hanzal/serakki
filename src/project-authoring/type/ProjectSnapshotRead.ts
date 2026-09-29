import type { Project } from "~/project-authoring/type/Project";

/** Native-only conditional read of an accepted repository publication; tokens never cross IPC. */
export type ProjectSnapshotRead =
	| {
			readonly status: "unchanged";
			readonly token: symbol;
	  }
	| {
			readonly status: "changed";
			readonly token: symbol;
			readonly project: Project;
	  };
