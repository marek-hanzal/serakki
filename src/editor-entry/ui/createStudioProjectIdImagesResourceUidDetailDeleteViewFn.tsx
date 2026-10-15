import { match } from "ts-pattern";
import { useSearch, getRouteApi } from "@tanstack/react-router";
import { EditorImageDeleteSection } from "~/image-authoring/ui/EditorImageDeleteSection";

export const createStudioProjectIdImagesResourceUidDetailDeleteViewFn = (
	routeId:
		| "/desktop/studio/$projectId/images/$resourceUid/detail/delete"
		| "/my/studio/$projectId/images/$resourceUid/detail/delete"
		| "/editor-demo/studio/$projectId/images/$resourceUid/detail/delete",
) => {
	return {
		component: () => {
			const { resourceUid } = getRouteApi(routeId).useParams();
			const search = useSearch({
				from: match(routeId)
					.with(
						"/my/studio/$projectId/images/$resourceUid/detail/delete",
						() => "/my/studio/$projectId/images" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/images/$resourceUid/detail/delete",
						() => "/editor-demo/studio/$projectId/images" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/images" as const),
			});
			return (
				<EditorImageDeleteSection
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
				/>
			);
		},
	};
};
