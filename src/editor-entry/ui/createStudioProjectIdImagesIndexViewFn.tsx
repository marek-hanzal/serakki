import { useEditorCatalogControls } from "~/editor-entry/ui/useEditorCatalogControls";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorImageManager } from "~/image-authoring/ui/EditorImageManager";

export const createStudioProjectIdImagesIndexViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/"
			| "/my/studio/$projectId/images/"
			| "/editor-demo/studio/$projectId/images/",
	) => ({
		component: () => {
			const search = getRouteApi(routeId).useSearch();
			const { projectId } = getRouteApi(routeId).useParams();
			const controls = useEditorCatalogControls({
				routeId,
				projectId,
				query: search.query ?? "",
			});
			return (
				<EditorImageManager
					filter={search.filter ?? "all"}
					filterEnabled={controls.enabled}
					query={search.query ?? ""}
					onFilterChangeFn={(filter) =>
						controls.changeSearchFn({
							filter,
						})
					}
					inputQuery={controls.inputQuery}
					onQueryChangeFn={controls.changeQueryFn}
				/>
			);
		},
	}),
);
