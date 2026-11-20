import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";
import { StudioMcpSections } from "~studio/authoring-mcp/ui/StudioMcpSections";

export const createStudioProjectIdMcpSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		"/_app/studio/$projectId/mcp/$sectionId" | "/studio-demo/studio/$projectId/mcp/$sectionId"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (StudioMcpSections.some((section) => section.id === params.sectionId)) return;
			throw Route.redirect({
				params: {
					...params,
					sectionId: "server",
				},
				replace: true,
			});
		},
	});
	return Route;
};
