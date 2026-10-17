import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { Outlet, useChildMatches, resolvePath, getRouteApi } from "@tanstack/react-router";
import { EditorArtworkSectionHelp } from "~/artwork-authoring/ui/EditorArtworkSectionHelp";
import { EditorArtworkDetail } from "~/artwork-authoring/ui/EditorArtworkDetail";

export const createStudioProjectIdArtworkResourceUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail"
			| "/my/studio/$projectId/artwork/$resourceUid/detail"
			| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				const section = useChildMatches({
					select: (matches) =>
						match<string | undefined>(matches.at(-1)?.routeId)
							.returnType<keyof typeof EditorArtworkSectionHelp>()
							.with(resolvePath(routeId, "./usage"), () => "usage")
							.with(resolvePath(routeId, "./notes"), () => "notes")
							.with(resolvePath(routeId, "./delete"), () => "delete")
							.otherwise(() => "overview"),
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
	},
);
