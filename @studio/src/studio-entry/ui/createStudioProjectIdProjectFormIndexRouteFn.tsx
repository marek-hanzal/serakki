import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectFormIndexRouteFn = (
	routeId: StudioFileRouteId<
		"/_app/studio/$projectId/project/form/" | "/studio-demo/studio/$projectId/project/form/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw Route.redirect({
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
