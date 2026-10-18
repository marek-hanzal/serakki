import { useEditorSearchDraft } from "~/editor-entry/ui/useEditorSearchDraft";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { List } from "~/item-authoring/ui/List";

export const createStudioProjectIdEditorItemsListViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/editor/items/list"
			| "/my/studio/$projectId/editor/items/list"
			| "/editor-demo/studio/$projectId/editor/items/list",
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
					<List
						query={search.query ?? ""}
						view={search.view ?? "name"}
						onViewChangeFn={(view) =>
							void navigateFn({
								replace: true,
								search: (current) => ({
									...current,
									view: view === "name" ? undefined : view,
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
