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
						onQueryChangeFn={(query) =>
							void navigateFn({
								replace: true,
								search: (current) => ({
									...current,
									query,
								}),
							})
						}
					/>
				);
			},
		};
	},
);
