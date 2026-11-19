import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdItemsItemUidDetailIndexRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/items/$itemUid/detail/"
		| "/studio-demo/studio/$projectId/items/$itemUid/detail/"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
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
