import { useEditorCatalogControls } from "~/editor-entry/ui/useEditorCatalogControls";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorArtworkManager } from "~/artwork-authoring/ui/EditorArtworkManager";

export const createStudioProjectIdArtworkIndexViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/"
			| "/my/studio/$projectId/artwork/"
			| "/editor-demo/studio/$projectId/artwork/",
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
				<EditorArtworkManager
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
