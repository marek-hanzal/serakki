import { createFileRoute } from "@tanstack/react-router";
import type { selectItemCollectionFn } from "~/item-authoring/fn/selectItemCollectionFn";

export const createStudioProjectIdEditorItemsListRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/items/list"
		| "/my/studio/$projectId/editor/items/list"
		| "/editor-demo/studio/$projectId/editor/items/list",
) => {
	interface EditorItemsRouteSearch {
		readonly query?: string;
		readonly view?: selectItemCollectionFn.View;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): EditorItemsRouteSearch => ({
			view: search.view === "with-note" ? search.view : undefined,
			query:
				typeof search.query === "string" && search.query.length > 0
					? search.query
					: undefined,
		}),
	});
};
