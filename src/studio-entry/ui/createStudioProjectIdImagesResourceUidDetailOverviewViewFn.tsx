import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioImageOverview } from "~/image-authoring/ui/StudioImageOverview";

export const createStudioProjectIdImagesResourceUidDetailOverviewViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/$resourceUid/detail/overview"
			| "/my/studio/$projectId/images/$resourceUid/detail/overview"
			| "/studio-demo/studio/$projectId/images/$resourceUid/detail/overview",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return <StudioImageOverview resourceUid={resourceUid} />;
			},
		};
	},
);
