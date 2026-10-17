import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorImageDeleteSection } from "~/image-authoring/ui/EditorImageDeleteSection";

export const createStudioProjectIdImagesResourceUidDetailDeleteViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/$resourceUid/detail/delete"
			| "/my/studio/$projectId/images/$resourceUid/detail/delete"
			| "/editor-demo/studio/$projectId/images/$resourceUid/detail/delete",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				return (
					<EditorImageDeleteSection
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
					/>
				);
			},
		};
	},
);
