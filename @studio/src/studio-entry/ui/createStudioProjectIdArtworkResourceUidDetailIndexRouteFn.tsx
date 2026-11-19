import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdArtworkResourceUidDetailIndexRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/artwork/$resourceUid/detail/"
		| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw redirect({
				from: routeId,
				to: "./overview",
				params,
				search,
				replace: true,
			});
		},
	});
	return Route;
};
