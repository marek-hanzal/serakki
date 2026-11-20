import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdItemsItemUidDetailIndexRouteFn = (
	routeId: StudioFileRouteId<
		| "/_app/studio/$projectId/items/$itemUid/detail/"
		| "/studio-demo/studio/$projectId/items/$itemUid/detail/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw Route.redirect({
				to: "./$sectionId",
				params: {
					...params,
					sectionId: "identity",
				},
				replace: true,
			});
		},
	});
	return Route;
};
