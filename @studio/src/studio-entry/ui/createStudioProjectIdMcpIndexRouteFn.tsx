import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdMcpIndexRouteFn = (
	routeId: StudioFileRouteId<
		"/_app/studio/$projectId/mcp/" | "/studio-demo/studio/$projectId/mcp/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw Route.redirect({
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
