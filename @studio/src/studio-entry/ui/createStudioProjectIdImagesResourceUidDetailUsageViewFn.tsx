import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioVisualUsage } from "~studio/resource-authoring/ui/StudioVisualUsage";

export const createStudioProjectIdImagesResourceUidDetailUsageViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/images/$resourceUid/detail/usage"
			| "/studio-demo/studio/$projectId/images/$resourceUid/detail/usage"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return (
					<StudioVisualUsage
						resourceUid={resourceUid}
						type="image"
					/>
				);
			},
		};
	},
);
