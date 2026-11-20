import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdImagesResourceUidDetailIndexRouteFn = (
	routeId: StudioFileRouteId<
		| "/_app/studio/$projectId/images/$resourceUid/detail/"
		| "/studio-demo/studio/$projectId/images/$resourceUid/detail/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw Route.redirect({
				to: "./overview",
				params,
				search,
				replace: true,
			});
		},
	});
	return Route;
};
