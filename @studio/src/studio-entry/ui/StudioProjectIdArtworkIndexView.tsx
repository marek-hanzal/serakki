import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioCatalogControls } from "~studio/studio-entry/ui/useStudioCatalogControls";
import { StudioArtworkManager } from "~studio/artwork-authoring/ui/StudioArtworkManager";

const routeId = "/_app/studio/$projectId/artwork/";
const route = getRouteApi(routeId);

export const StudioProjectIdArtworkIndexView = createClientOnlyFn(() => {
	const search = route.useSearch();
	const { projectId } = route.useParams();
	const controls = useStudioCatalogControls({
		routeId,
		projectId,
		query: search.query ?? "",
	});
	return (
		<StudioArtworkManager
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
