import { StudioProjectContext } from "~studio/authoring-session/ui/StudioProjectContext";
import { useContext } from "react";
import type { StudioProjectSearch } from "~studio/project-search/type/StudioProjectSearch";

/** Shares catalog indexes across all consumers of the exact mounted publication. */
export const useStudioProjectSearch = (): StudioProjectSearch => {
	const project = useContext(StudioProjectContext);
	if (project === undefined) throw new Error("Studio project provider is missing.");
	return project.search;
};
