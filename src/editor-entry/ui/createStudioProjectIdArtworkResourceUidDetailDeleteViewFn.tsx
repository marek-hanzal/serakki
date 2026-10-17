import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorArtworkDeleteSection } from "~/artwork-authoring/ui/EditorArtworkDeleteSection";

export const createStudioProjectIdArtworkResourceUidDetailDeleteViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/delete"
			| "/my/studio/$projectId/artwork/$resourceUid/detail/delete"
			| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				return (
					<EditorArtworkDeleteSection
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
					/>
				);
			},
		};
	},
);
