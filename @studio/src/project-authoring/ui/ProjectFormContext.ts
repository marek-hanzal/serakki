import { createContext } from "react";
import type { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";

export const ProjectFormContext = createContext<useProjectFormController.Output | undefined>(
	undefined,
);
