import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi } from "@tanstack/react-router";
import { TemplateDetail } from "~/template-authoring/ui/TemplateDetail";

export const createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId"
			| "/my/studio/$projectId/templates/$templateUid/detail/$sectionId"
			| "/studio-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
	) => {
		return {
			component: () => {
				const { templateUid, sectionId } = getRouteApi(routeId).useParams();
				return (
					<TemplateDetail
						key={templateUid}
						templateUid={templateUid}
						section={match(sectionId)
							.with("board", () => "board" as const)
							.with("atmosphere", () => "atmosphere" as const)
							.with("delete", () => "delete" as const)
							.otherwise(() => "general" as const)}
					/>
				);
			},
		};
	},
);
