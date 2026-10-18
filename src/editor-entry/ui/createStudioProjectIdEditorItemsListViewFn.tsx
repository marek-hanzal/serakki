import { useEditorSearchDraft } from "~/editor-entry/ui/useEditorSearchDraft";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useEditorCatalogNavigation } from "~/editor-entry/ui/useEditorCatalogNavigation";
import { List } from "~/item-authoring/ui/List";

export const createStudioProjectIdEditorItemsListViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/editor/items/list"
			| "/my/studio/$projectId/editor/items/list"
			| "/editor-demo/studio/$projectId/editor/items/list",
	) => ({
		component: () => {
			const search = getRouteApi(routeId).useSearch();
			const { projectId } = getRouteApi(routeId).useParams();
			const router = useRouter();
			const navigation = useEditorCatalogNavigation({
				routeId,
				projectId,
			});
			const draft = useEditorSearchDraft({
				routeId,
				projectId,
				query: search.query ?? "",
			});
			return (
				<List
					query={search.query ?? ""}
					view={search.view ?? "name"}
					viewEnabled={navigation.enabled}
					onViewChangeFn={(view) =>
						navigation.replaceFn(() =>
							router.buildLocation({
								from: routeId,
								to: ".",
								search: (current) => ({
									...current,
									view: view === "name" ? undefined : view,
								}),
							}),
						)
					}
					inputQuery={draft.inputQuery}
					onQueryChangeFn={draft.changeFn}
				/>
			);
		},
	}),
);
