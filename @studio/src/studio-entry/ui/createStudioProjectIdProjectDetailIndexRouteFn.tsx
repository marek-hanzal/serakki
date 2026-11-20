import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectDetailIndexRouteFn = (
	routeId: StudioFileRouteId<
		"/_app/studio/$projectId/project/detail/" | "/studio-demo/studio/$projectId/project/detail/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw Route.redirect({
				to: "./$sectionId",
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
