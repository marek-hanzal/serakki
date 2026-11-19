import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioVisualEdit } from "~studio/resource-authoring/ui/StudioVisualEdit";

export const createStudioProjectIdArtworkResourceUidEditViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/artwork/$resourceUid/edit"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/edit"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				return (
					<StudioVisualEdit
						key={resourceUid}
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
						type="artwork"
					/>
				);
			},
		};
	},
);
