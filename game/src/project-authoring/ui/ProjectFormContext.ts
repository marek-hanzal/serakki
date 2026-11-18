import { createContext } from "react";
import type { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";

export const ProjectFormContext = createContext<useProjectFormController.Output | undefined>(
	undefined,
);
