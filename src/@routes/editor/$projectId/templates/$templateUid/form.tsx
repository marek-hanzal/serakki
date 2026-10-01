import { createFileRoute, getRouteApi, useParams } from "@tanstack/react-router";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";
export const Route = createFileRoute("/editor/$projectId/templates/$templateUid/form")({
	component: () => {
		const { templateUid } = getRouteApi(
			"/editor/$projectId/templates/$templateUid/form",
		).useParams();
		const params = useParams({
			strict: false,
		});
		const project = useEditorProject();
		const template = project.config.templates?.find((entry) => entry.uid === templateUid);
		const seed = useEditorRetainedSource(
			JSON.stringify([
				project.projectId,
				"template",
				templateUid,
			]),
			template,
		);
		if (seed === undefined && templateUid !== "new") return <p>Template not found.</p>;
		return (
			<TemplateForm
				key={templateUid}
				template={seed}
				section={params.sectionId === "board" ? "board" : "general"}
			/>
		);
	},
});
