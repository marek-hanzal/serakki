import { match } from "ts-pattern";
import { getRouteApi, Outlet, useChildMatches, useSearch } from "@tanstack/react-router";
import { EditorImageSectionHelp } from "~/image-authoring/ui/EditorImageSectionHelp";
import { EditorVisualDetail } from "~/resource-authoring/ui/EditorVisualDetail";

export const createStudioProjectIdImagesResourceUidDetailViewFn = (
	routeId:
		| "/desktop/studio/$projectId/images/$resourceUid/detail"
		| "/my/studio/$projectId/images/$resourceUid/detail"
		| "/editor-demo/studio/$projectId/images/$resourceUid/detail",
) => {
	return {
		component: () => {
			const { resourceUid } = getRouteApi(routeId).useParams();
			const search = useSearch({
				from: match(routeId)
					.with(
						"/my/studio/$projectId/images/$resourceUid/detail",
						() => "/my/studio/$projectId/images" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/images/$resourceUid/detail",
						() => "/editor-demo/studio/$projectId/images" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/images" as const),
			});
			const section = useChildMatches({
				select: (matches) =>
					match(matches.at(-1)?.routeId)
						.with(
							match(routeId)
								.with(
									"/my/studio/$projectId/images/$resourceUid/detail",
									() =>
										"/my/studio/$projectId/images/$resourceUid/detail/usage" as const,
								)
								.with(
									"/editor-demo/studio/$projectId/images/$resourceUid/detail",
									() =>
										"/editor-demo/studio/$projectId/images/$resourceUid/detail/usage" as const,
								)
								.otherwise(
									() =>
										"/desktop/studio/$projectId/images/$resourceUid/detail/usage" as const,
								),
							() => "usage" as const,
						)
						.with(
							match(routeId)
								.with(
									"/my/studio/$projectId/images/$resourceUid/detail",
									() =>
										"/my/studio/$projectId/images/$resourceUid/detail/notes" as const,
								)
								.with(
									"/editor-demo/studio/$projectId/images/$resourceUid/detail",
									() =>
										"/editor-demo/studio/$projectId/images/$resourceUid/detail/notes" as const,
								)
								.otherwise(
									() =>
										"/desktop/studio/$projectId/images/$resourceUid/detail/notes" as const,
								),
							() => "notes" as const,
						)
						.with(
							match(routeId)
								.with(
									"/my/studio/$projectId/images/$resourceUid/detail",
									() =>
										"/my/studio/$projectId/images/$resourceUid/detail/delete" as const,
								)
								.with(
									"/editor-demo/studio/$projectId/images/$resourceUid/detail",
									() =>
										"/editor-demo/studio/$projectId/images/$resourceUid/detail/delete" as const,
								)
								.otherwise(
									() =>
										"/desktop/studio/$projectId/images/$resourceUid/detail/delete" as const,
								),
							() => "delete" as const,
						)
						.otherwise(() => "overview" as const),
			});
			return (
				<EditorVisualDetail
					type="image"
					help={EditorImageSectionHelp[section]}
					contentMode={
						section === "overview" || section === "notes" ? "viewport" : "scroll"
					}
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
				>
					<Outlet />
				</EditorVisualDetail>
			);
		},
	};
};
