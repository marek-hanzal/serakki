import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioCatalogControls } from "~studio/authoring-shell/ui/useStudioCatalogControls";
import { List } from "~studio/item-authoring/ui/List";

const routeId = "/_app/studio/$projectId/items/list";
const route = getRouteApi(routeId);

export const ListRoute = createClientOnlyFn(() => {
	const search = route.useSearch();
	const { projectId } = route.useParams();
	const controls = useStudioCatalogControls({
		routeId,
		projectId,
		query: search.query ?? "",
	});
	return (
		<List
			query={search.query ?? ""}
			inputQuery={controls.inputQuery}
			onQueryChangeFn={controls.changeQueryFn}
		/>
	);
});
