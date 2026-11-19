import { ProjectFormContext } from "~studio/project-authoring/ui/ProjectFormContext";
import { useContext } from "react";

/** Reads the one local Project draft shared by every routed Project section. */
export const useProjectFormSession = () => {
	const session = useContext(ProjectFormContext);
	if (session === undefined) throw new Error("Project routes require StudioProjectFormProvider.");
	return session;
};
