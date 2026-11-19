import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { useStudioCatalogControls } from "~studio/studio-entry/ui/useStudioCatalogControls";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioArtworkManager } from "~studio/artwork-authoring/ui/StudioArtworkManager";

export const createStudioProjectIdArtworkIndexViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			"/desktop/studio/$projectId/artwork/" | "/studio-demo/studio/$projectId/artwork/"
		>,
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
		},
	}),
);
