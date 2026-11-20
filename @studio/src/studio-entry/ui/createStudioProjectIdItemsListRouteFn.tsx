import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdItemsListRouteFn = (
	routeId: StudioFileRouteId<
		"/_app/studio/$projectId/items/list" | "/studio-demo/studio/$projectId/items/list"
	>,
) => {
	interface ItemsRouteSearch {
		readonly query?: string;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): ItemsRouteSearch => ({
			query:
				typeof search.query === "string" && search.query.length > 0
					? search.query
					: undefined,
		}),
	});
};
