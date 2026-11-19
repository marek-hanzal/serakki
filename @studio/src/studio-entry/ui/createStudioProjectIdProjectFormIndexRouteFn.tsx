import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectFormIndexRouteFn = (
	routeId: StudioFileRouteId<
		"/desktop/studio/$projectId/project/form/" | "/studio-demo/studio/$projectId/project/form/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw redirect({
				from: routeId,
				to: "./$sectionId",
				params: {
					...params,
					sectionId: "general",
				},
				search,
				replace: true,
			});
		},
	});
	return Route;
};
