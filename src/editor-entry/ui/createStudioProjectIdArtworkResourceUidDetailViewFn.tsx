import { match } from "ts-pattern";
import { Outlet, useChildMatches, useSearch, getRouteApi } from "@tanstack/react-router";
import { EditorArtworkSectionHelp } from "~/artwork-authoring/ui/EditorArtworkSectionHelp";
import { EditorArtworkDetail } from "~/artwork-authoring/ui/EditorArtworkDetail";

export const createStudioProjectIdArtworkResourceUidDetailViewFn = (
	routeId:
		| "/desktop/studio/$projectId/artwork/$resourceUid/detail"
		| "/my/studio/$projectId/artwork/$resourceUid/detail"
		| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail",
) => {
	return {
		component: () => {
			const { resourceUid } = getRouteApi(routeId).useParams();
			const search = useSearch({
				from: match(routeId)
					.with(
						"/my/studio/$projectId/artwork/$resourceUid/detail",
						() => "/my/studio/$projectId/artwork" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/artwork/$resourceUid/detail",
						() => "/editor-demo/studio/$projectId/artwork" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/artwork" as const),
			});
			const section = useChildMatches({
				select: (matches) =>
					match(matches.at(-1)?.routeId)
						.with(
							match(routeId)
								.with(
									"/my/studio/$projectId/artwork/$resourceUid/detail",
									() =>
										"/my/studio/$projectId/artwork/$resourceUid/detail/usage" as const,
								)
								.with(
									"/editor-demo/studio/$projectId/artwork/$resourceUid/detail",
									() =>
										"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/usage" as const,
								)
								.otherwise(
									() =>
										"/desktop/studio/$projectId/artwork/$resourceUid/detail/usage" as const,
								),
							() => "usage" as const,
						)
						.with(
							match(routeId)
								.with(
									"/my/studio/$projectId/artwork/$resourceUid/detail",
									() =>
										"/my/studio/$projectId/artwork/$resourceUid/detail/notes" as const,
								)
								.with(
									"/editor-demo/studio/$projectId/artwork/$resourceUid/detail",
									() =>
										"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/notes" as const,
								)
								.otherwise(
									() =>
										"/desktop/studio/$projectId/artwork/$resourceUid/detail/notes" as const,
								),
							() => "notes" as const,
						)
						.with(
							match(routeId)
								.with(
									"/my/studio/$projectId/artwork/$resourceUid/detail",
									() =>
										"/my/studio/$projectId/artwork/$resourceUid/detail/delete" as const,
								)
								.with(
									"/editor-demo/studio/$projectId/artwork/$resourceUid/detail",
									() =>
										"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/delete" as const,
								)
								.otherwise(
									() =>
										"/desktop/studio/$projectId/artwork/$resourceUid/detail/delete" as const,
								),
							() => "delete" as const,
						)
						.otherwise(() => "overview" as const),
			});
			return (
				<EditorArtworkDetail
					help={EditorArtworkSectionHelp[section]}
					contentMode={
						section === "overview" || section === "notes" ? "viewport" : "scroll"
					}
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
				>
					<Outlet />
				</EditorArtworkDetail>
			);
		},
	};
};
