import { match } from "ts-pattern";
import { useSearch, getRouteApi } from "@tanstack/react-router";
import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";

export const createStudioProjectIdArtworkResourceUidEditViewFn = (
	routeId:
		| "/desktop/studio/$projectId/artwork/$resourceUid/edit"
		| "/my/studio/$projectId/artwork/$resourceUid/edit"
		| "/editor-demo/studio/$projectId/artwork/$resourceUid/edit",
) => {
	return {
		component: () => {
			const { resourceUid } = getRouteApi(routeId).useParams();
			const search = useSearch({
				from: match(routeId)
					.with(
						"/my/studio/$projectId/artwork/$resourceUid/edit",
						() => "/my/studio/$projectId/artwork" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/artwork/$resourceUid/edit",
						() => "/editor-demo/studio/$projectId/artwork" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/artwork" as const),
			});
			return (
				<EditorVisualEdit
					key={resourceUid}
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
					type="artwork"
				/>
			);
		},
	};
};
