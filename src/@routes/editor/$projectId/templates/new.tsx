import { createFileRoute, useParams } from "@tanstack/react-router";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";

export const Route = createFileRoute("/editor/$projectId/templates/new")({
	component: () => {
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
	},
});
