import { useStudioCatalogControls } from "~/studio-entry/ui/useStudioCatalogControls";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { List } from "~/item-authoring/ui/List";

export const createStudioProjectIdItemsListViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/items/list"
			| "/my/studio/$projectId/items/list"
			| "/studio-demo/studio/$projectId/items/list",
	) => ({
		component: () => {
			const search = getRouteApi(routeId).useSearch();
			const { projectId } = getRouteApi(routeId).useParams();
			const controls = useStudioCatalogControls({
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
