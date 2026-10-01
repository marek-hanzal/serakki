import { createFileRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import { EditorImageManager } from "~/image-authoring/ui/EditorImageManager";

export const Route = createFileRoute("/editor/$projectId/images/")({
	component: () => {
		const search = getRouteApi("/editor/$projectId/images/").useSearch();
		const navigateFn = useNavigate({
			from: "/editor/$projectId/images/",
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
});
