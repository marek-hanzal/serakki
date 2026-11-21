import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioCatalogControls } from "~studio/authoring-shell/ui/useStudioCatalogControls";
import { StudioImageManager } from "~studio/image-authoring/ui/StudioImageManager";

const routeId = "/_app/studio/$projectId/images/";
const route = getRouteApi(routeId);

export const StudioImageManagerRoute = createClientOnlyFn(() => {
	const search = route.useSearch();
	const { projectId } = route.useParams();
	const controls = useStudioCatalogControls({
		routeId,
		projectId,
		query: search.query ?? "",
	});
	return (
		<StudioImageManager
			filter={search.filter ?? "all"}
			filterEnabled={controls.enabled}
			query={search.query ?? ""}
			onFilterChangeFn={(filter) =>
				controls.changeSearchFn({
					filter,
				})
			}
			inputQuery={controls.inputQuery}
			onQueryChangeFn={controls.changeQueryFn}
		/>
	);
});
