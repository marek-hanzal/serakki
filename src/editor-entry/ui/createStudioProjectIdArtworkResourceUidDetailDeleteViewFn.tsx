import { match } from "ts-pattern";
import { useSearch, getRouteApi } from "@tanstack/react-router";
import { EditorArtworkDeleteSection } from "~/artwork-authoring/ui/EditorArtworkDeleteSection";

export const createStudioProjectIdArtworkResourceUidDetailDeleteViewFn = (
	routeId:
		| "/desktop/studio/$projectId/artwork/$resourceUid/detail/delete"
		| "/my/studio/$projectId/artwork/$resourceUid/detail/delete"
		| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
) => {
	return {
		component: () => {
			const { resourceUid } = getRouteApi(routeId).useParams();
			const search = useSearch({
				from: match(routeId)
					.with(
						"/my/studio/$projectId/artwork/$resourceUid/detail/delete",
						() => "/my/studio/$projectId/artwork" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
						() => "/editor-demo/studio/$projectId/artwork" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/artwork" as const),
			});
			return (
				<EditorArtworkDeleteSection
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
				/>
			);
		},
	};
};
