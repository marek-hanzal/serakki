import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorArtworkUsage } from "~/artwork-authoring/ui/EditorArtworkUsage";

export const createStudioProjectIdArtworkResourceUidDetailUsageViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/usage"
			| "/my/studio/$projectId/artwork/$resourceUid/detail/usage"
			| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail/usage",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return <EditorArtworkUsage resourceUid={resourceUid} />;
			},
		};
	},
);
