import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

/** Studio persistence may fail independently; gameplay must still boot. */
export type StudioProjectServiceOwnership =
	| {
			readonly type: "ready";
			readonly repository: OwnedStudioProjectRepository;
	  }
	| {
			readonly type: "unavailable";
			readonly message: string;
	  };
