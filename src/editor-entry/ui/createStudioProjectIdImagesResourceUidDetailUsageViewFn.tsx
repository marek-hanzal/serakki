import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorVisualUsage } from "~/resource-authoring/ui/EditorVisualUsage";

export const createStudioProjectIdImagesResourceUidDetailUsageViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/$resourceUid/detail/usage"
			| "/my/studio/$projectId/images/$resourceUid/detail/usage"
			| "/editor-demo/studio/$projectId/images/$resourceUid/detail/usage",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return (
					<EditorVisualUsage
						resourceUid={resourceUid}
						type="image"
					/>
				);
			},
		};
	},
);
