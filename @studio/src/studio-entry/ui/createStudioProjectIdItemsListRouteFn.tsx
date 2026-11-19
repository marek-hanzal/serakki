import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";
import type { selectItemCollectionFn } from "~studio/item-authoring/fn/selectItemCollectionFn";

export const createStudioProjectIdItemsListRouteFn = (
	routeId: StudioFileRouteId<
		"/desktop/studio/$projectId/items/list" | "/studio-demo/studio/$projectId/items/list"
	>,
) => {
	interface ItemsRouteSearch {
		readonly query?: string;
		readonly view?: selectItemCollectionFn.View;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): ItemsRouteSearch => ({
			view: search.view === "with-note" ? search.view : undefined,
			query:
				typeof search.query === "string" && search.query.length > 0
					? search.query
					: undefined,
		}),
	});
};
