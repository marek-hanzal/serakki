import type { StudioFileRouteId } from "~/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioArtworkOverview } from "~/artwork-authoring/ui/StudioArtworkOverview";

export const createStudioProjectIdArtworkResourceUidDetailOverviewViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/overview"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail/overview"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return <StudioArtworkOverview resourceUid={resourceUid} />;
			},
		};
	},
);
