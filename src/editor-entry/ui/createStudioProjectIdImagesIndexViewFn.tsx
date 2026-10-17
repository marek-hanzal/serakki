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
				const navigateFn = useNavigate({
					from: routeId,
				});
				const updateSearchFn = (change: {
					readonly filter?: ImageCatalogFilterSchema.Type;
					readonly query?: string;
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
						onQueryChangeFn={(query) =>
							updateSearchFn({
								query,
							})
						}
					/>
				);
			},
		};
	},
);
