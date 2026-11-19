import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectIndexRouteFn = (
	routeId: StudioFileRouteId<
		"/desktop/studio/$projectId/project/" | "/studio-demo/studio/$projectId/project/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./detail/$sectionId",
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
	return Route;
};
