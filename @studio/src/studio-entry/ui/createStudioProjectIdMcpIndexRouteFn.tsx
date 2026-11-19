import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdMcpIndexRouteFn = (
	routeId: StudioFileRouteId<
		"/desktop/studio/$projectId/mcp/" | "/studio-demo/studio/$projectId/mcp/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./$sectionId",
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
