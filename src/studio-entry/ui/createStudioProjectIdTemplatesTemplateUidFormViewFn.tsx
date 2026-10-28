import { match } from "ts-pattern";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useParams } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";

export const createStudioProjectIdTemplatesTemplateUidFormViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/templates/$templateUid/form"
			| "/my/studio/$projectId/templates/$templateUid/form"
			| "/studio-demo/studio/$projectId/templates/$templateUid/form",
	) => {
		return {
			component: () => {
				const { templateUid } = getRouteApi(routeId).useParams();
				const params = useParams({
					strict: false,
				});
				const project = useStudioProject();
				const template = project.config.templates?.find(
					(entry) => entry.uid === templateUid,
				);
				const seed = useStudioRetainedSource(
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
						section={match(params.sectionId)
							.with("board", () => "board" as const)
							.with("atmosphere", () => "atmosphere" as const)
							.otherwise(() => "general" as const)}
					/>
				);
			},
		};
	},
);
