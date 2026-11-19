import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createContext } from "react";
import type { StudioProjectSearch } from "~studio/project-search/type/StudioProjectSearch";

/** Carries the latest canonical repository snapshot through one mounted project route. */
export const StudioProjectContext = createContext<
	| {
			readonly project: ProjectPayloadSchema.Type;
			readonly search: StudioProjectSearch;
	  }
	| undefined
>(undefined);
