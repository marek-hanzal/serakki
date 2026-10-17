import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorArtworkOverview } from "~/artwork-authoring/ui/EditorArtworkOverview";

export const createStudioProjectIdArtworkResourceUidDetailOverviewViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/overview"
			| "/my/studio/$projectId/artwork/$resourceUid/detail/overview"
			| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail/overview",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return <EditorArtworkOverview resourceUid={resourceUid} />;
			},
		};
	},
);
