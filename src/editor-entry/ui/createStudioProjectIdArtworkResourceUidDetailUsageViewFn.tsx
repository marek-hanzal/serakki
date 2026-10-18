import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorVisualUsage } from "~/resource-authoring/ui/EditorVisualUsage";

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
				return (
					<EditorVisualUsage
						resourceUid={resourceUid}
						type="artwork"
					/>
				);
			},
		};
	},
);
