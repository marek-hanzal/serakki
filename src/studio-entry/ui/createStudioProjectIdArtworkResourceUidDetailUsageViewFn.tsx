import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioVisualUsage } from "~/resource-authoring/ui/StudioVisualUsage";

export const createStudioProjectIdArtworkResourceUidDetailUsageViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/usage"
			| "/my/studio/$projectId/artwork/$resourceUid/detail/usage"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail/usage",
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
