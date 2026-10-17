import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";

export const createStudioProjectIdArtworkResourceUidEditViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/$resourceUid/edit"
			| "/my/studio/$projectId/artwork/$resourceUid/edit"
			| "/editor-demo/studio/$projectId/artwork/$resourceUid/edit",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				return (
					<EditorVisualEdit
						key={resourceUid}
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
						type="artwork"
					/>
				);
			},
		};
	},
);
