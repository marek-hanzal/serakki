import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioMcp } from "~studio/authoring-mcp/ui/StudioMcp";
import { StudioMcpSections } from "~studio/authoring-mcp/ui/StudioMcpSections";

export const createStudioProjectIdMcpSectionIdViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/mcp/$sectionId"
			| "/studio-demo/studio/$projectId/mcp/$sectionId"
		>,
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
