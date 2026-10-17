import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";

export const createStudioProjectIdImagesResourceUidEditViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/$resourceUid/edit"
			| "/my/studio/$projectId/images/$resourceUid/edit"
			| "/editor-demo/studio/$projectId/images/$resourceUid/edit",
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
						type="image"
					/>
				);
			},
		};
	},
);
