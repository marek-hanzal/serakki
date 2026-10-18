import { useEditorSearchDraft } from "~/editor-entry/ui/useEditorSearchDraft";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import { EditorImageManager } from "~/image-authoring/ui/EditorImageManager";

export const createStudioProjectIdImagesIndexViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/"
			| "/my/studio/$projectId/images/"
			| "/editor-demo/studio/$projectId/images/",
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
				const updateSearchFn = (change: {
					readonly filter?: ImageCatalogFilterSchema.Type;
				}) =>
					void navigateFn({
						replace: true,
						search: (current) => ({
							...current,
							...change,
						}),
					});
				return (
					<EditorImageManager
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						onFilterChangeFn={(filter) =>
							updateSearchFn({
								filter,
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
