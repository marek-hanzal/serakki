import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioArtworkDeleteSection } from "~/artwork-authoring/ui/StudioArtworkDeleteSection";

export const createStudioProjectIdArtworkResourceUidDetailDeleteViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/delete"
			| "/my/studio/$projectId/artwork/$resourceUid/detail/delete"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				return (
					<StudioArtworkDeleteSection
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
					/>
				);
			},
		};
	},
);
