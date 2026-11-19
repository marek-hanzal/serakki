import { StudioProjectContext } from "~studio/authoring-session/ui/StudioProjectContext";
import { useContext } from "react";

/** Reads the latest canonical Studio project snapshot published by its repository owner. */
export const useStudioProject = () => {
	const project = useContext(StudioProjectContext);
	if (project === undefined) throw new Error("Studio project provider is missing.");
	return project.project;
};
