import { ProjectFormContext } from "~/project-authoring/ui/ProjectFormContext";
import { type PropsWithChildren } from "react";
import type { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";

export const ProjectFormProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: useProjectFormController.Output;
}>) => <ProjectFormContext value={value}>{children}</ProjectFormContext>;
