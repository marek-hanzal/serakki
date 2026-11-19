import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { StudioMcpSections } from "~studio/authoring-mcp/ui/StudioMcpSections";

export const createStudioProjectIdMcpSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/mcp/$sectionId"
		| "/studio-demo/studio/$projectId/mcp/$sectionId"
	>,
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (StudioMcpSections.some((section) => section.id === params.sectionId)) return;
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "server",
				},
				replace: true,
			});
		},
	});
};
