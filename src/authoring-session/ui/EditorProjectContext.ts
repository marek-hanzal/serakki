import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createContext } from "react";
import type { EditorProjectSearch } from "~/project-search/type/EditorProjectSearch";

/** Carries the latest canonical repository snapshot through one mounted project route. */
export const EditorProjectContext = createContext<
	| {
			readonly project: ProjectPayloadSchema.Type;
			readonly search: EditorProjectSearch;
	  }
	| undefined
>(undefined);
