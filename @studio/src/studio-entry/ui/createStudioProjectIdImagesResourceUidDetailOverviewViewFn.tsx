import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioImageOverview } from "~studio/image-authoring/ui/StudioImageOverview";

export const createStudioProjectIdImagesResourceUidDetailOverviewViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/images/$resourceUid/detail/overview"
			| "/studio-demo/studio/$projectId/images/$resourceUid/detail/overview"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return <StudioImageOverview resourceUid={resourceUid} />;
			},
		};
	},
);
