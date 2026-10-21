import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioMcp } from "~/authoring-mcp/ui/StudioMcp";
import { StudioMcpSections } from "~/authoring-mcp/ui/StudioMcpSections";

export const createStudioProjectIdMcpSectionIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/mcp/$sectionId"
			| "/my/studio/$projectId/mcp/$sectionId"
			| "/studio-demo/studio/$projectId/mcp/$sectionId",
	) => {
		return {
			component: () => {
				const { sectionId } = getRouteApi(routeId).useParams();
				return (
					<StudioMcp
						section={
							StudioMcpSections.find((section) => section.id === sectionId)?.id ??
							"server"
						}
					/>
				);
			},
		};
	},
);
