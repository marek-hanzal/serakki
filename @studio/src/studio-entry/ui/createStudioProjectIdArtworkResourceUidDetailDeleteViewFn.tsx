import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioArtworkDeleteSection } from "~studio/artwork-authoring/ui/StudioArtworkDeleteSection";

export const createStudioProjectIdArtworkResourceUidDetailDeleteViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/delete"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail/delete"
		>,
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
