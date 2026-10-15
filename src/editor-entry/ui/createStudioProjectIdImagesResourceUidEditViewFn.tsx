import { match } from "ts-pattern";
import { getRouteApi, useSearch } from "@tanstack/react-router";
import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";

export const createStudioProjectIdImagesResourceUidEditViewFn = (
	routeId:
		| "/desktop/studio/$projectId/images/$resourceUid/edit"
		| "/my/studio/$projectId/images/$resourceUid/edit"
		| "/editor-demo/studio/$projectId/images/$resourceUid/edit",
) => {
	return {
		component: () => {
			const { resourceUid } = getRouteApi(routeId).useParams();
			const search = useSearch({
				from: match(routeId)
					.with(
						"/my/studio/$projectId/images/$resourceUid/edit",
						() => "/my/studio/$projectId/images" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/images/$resourceUid/edit",
						() => "/editor-demo/studio/$projectId/images" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/images" as const),
			});
			return (
				<EditorVisualEdit
					key={resourceUid}
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
					type="image"
				/>
			);
		},
	};
};
