import { match } from "ts-pattern";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { EditorArtworkManager } from "~/artwork-authoring/ui/EditorArtworkManager";

export const createStudioProjectIdArtworkIndexViewFn = (
	routeId:
		| "/desktop/studio/$projectId/artwork/"
		| "/my/studio/$projectId/artwork/"
		| "/editor-demo/studio/$projectId/artwork/",
) => {
	const artworkRouteId = match(routeId)
		.with("/my/studio/$projectId/artwork/", () => "/my/studio/$projectId/artwork" as const)
		.with(
			"/editor-demo/studio/$projectId/artwork/",
			() => "/editor-demo/studio/$projectId/artwork" as const,
		)
		.otherwise(() => "/desktop/studio/$projectId/artwork" as const);
	return {
		component: () => {
			const search = useSearch({
				from: artworkRouteId,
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
};
