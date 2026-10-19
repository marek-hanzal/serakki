import { useEditorCatalogControls } from "~/editor-entry/ui/useEditorCatalogControls";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { List } from "~/item-authoring/ui/List";

export const createStudioProjectIdEditorItemsListViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/editor/items/list"
			| "/my/studio/$projectId/editor/items/list"
			| "/editor-demo/studio/$projectId/editor/items/list",
	) => ({
		component: () => {
			const search = getRouteApi(routeId).useSearch();
			const { projectId } = getRouteApi(routeId).useParams();
			const controls = useEditorCatalogControls({
				routeId,
				projectId,
				query: search.query ?? "",
			});
			return (
				<List
					query={search.query ?? ""}
					view={search.view ?? "name"}
					viewEnabled={controls.enabled}
					onViewChangeFn={(view) =>
						controls.changeSearchFn({
							view: view === "name" ? undefined : view,
						})
					}
					inputQuery={controls.inputQuery}
					onQueryChangeFn={controls.changeQueryFn}
				/>
			);
		},
	}),
);
