import { useEditorSearchDraft } from "~/editor-entry/ui/useEditorSearchDraft";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { EditorArtworkManager } from "~/artwork-authoring/ui/EditorArtworkManager";
import { useEditorCatalogNavigation } from "~/editor-entry/ui/useEditorCatalogNavigation";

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
				<EditorArtworkManager
					filter={search.filter ?? "all"}
					filterEnabled={navigation.enabled}
					query={search.query ?? ""}
					onFilterChangeFn={(filter) =>
						navigation.replaceFn(() =>
							router.buildLocation({
								from: routeId,
								to: ".",
								search: (current) => ({
									...current,
									filter,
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
