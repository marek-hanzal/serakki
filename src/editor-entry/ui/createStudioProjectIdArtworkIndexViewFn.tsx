import { useEditorSearchDraft } from "~/editor-entry/ui/useEditorSearchDraft";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { EditorArtworkManager } from "~/artwork-authoring/ui/EditorArtworkManager";

export const createStudioProjectIdArtworkIndexViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/"
			| "/my/studio/$projectId/artwork/"
			| "/editor-demo/studio/$projectId/artwork/",
	) => {
		return {
			component: () => {
				const search = getRouteApi(routeId).useSearch();
				const { projectId } = getRouteApi(routeId).useParams();
				const draft = useEditorSearchDraft({
					routeId,
					projectId,
					query: search.query ?? "",
				});
				const navigateFn = useNavigate({
					from: routeId,
				});
				return (
					<EditorArtworkManager
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						onFilterChangeFn={(filter) =>
							void navigateFn({
								replace: true,
								search: (current) => ({
									...current,
									filter,
								}),
							})
						}
						inputQuery={draft.inputQuery}
						onQueryChangeFn={draft.changeFn}
					/>
				);
			},
		};
	},
);
