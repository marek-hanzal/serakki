import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorImageOverview } from "~/image-authoring/ui/EditorImageOverview";

export const createStudioProjectIdImagesResourceUidDetailOverviewViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/$resourceUid/detail/overview"
			| "/my/studio/$projectId/images/$resourceUid/detail/overview"
			| "/editor-demo/studio/$projectId/images/$resourceUid/detail/overview",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				return <EditorImageOverview resourceUid={resourceUid} />;
			},
		};
	},
);
