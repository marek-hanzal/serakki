import { createClientOnlyFn } from "@tanstack/react-start";
import { useParams } from "@tanstack/react-router";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";

export const StudioProjectIdTemplatesNewView = {
	component: createClientOnlyFn(() => {
		const project = useEditorProject();
		const params = useParams({
			strict: false,
		});
		return (
			<TemplateForm
				key={project.projectId}
				section={params.sectionId === "board" ? "board" : "general"}
			/>
		);
	}),
};
