import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioVisualUsage } from "~studio/resource-authoring/ui/StudioVisualUsage";

export const createStudioProjectIdArtworkResourceUidDetailUsageViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/usage"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail/usage"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return (
					<StudioVisualUsage
						resourceUid={resourceUid}
						type="artwork"
					/>
				);
			},
		};
	},
);
