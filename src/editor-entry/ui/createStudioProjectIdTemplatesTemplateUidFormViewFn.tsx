import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useParams } from "@tanstack/react-router";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";

export const createStudioProjectIdTemplatesTemplateUidFormViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/templates/$templateUid/form"
			| "/my/studio/$projectId/templates/$templateUid/form"
			| "/editor-demo/studio/$projectId/templates/$templateUid/form",
	) => {
		return {
			component: () => {
				const { templateUid } = getRouteApi(routeId).useParams();
				const params = useParams({
					strict: false,
				});
				const project = useEditorProject();
				const template = project.config.templates?.find(
					(entry) => entry.uid === templateUid,
				);
				const seed = useEditorRetainedSource(
					JSON.stringify([
						project.projectId,
						"template",
						templateUid,
					]),
					template,
				);
				if (seed === undefined) return <p>Template not found.</p>;
				return (
					<TemplateForm
						key={templateUid}
						template={seed}
						section={params.sectionId === "board" ? "board" : "general"}
					/>
				);
			},
		};
	},
);
