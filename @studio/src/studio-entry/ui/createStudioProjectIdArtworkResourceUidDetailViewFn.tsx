import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { Outlet, useChildMatches, resolvePath, getRouteApi } from "@tanstack/react-router";
import { StudioArtworkSectionHelp } from "~studio/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioArtworkDetail } from "~studio/artwork-authoring/ui/StudioArtworkDetail";

export const createStudioProjectIdArtworkResourceUidDetailViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				const section = useChildMatches({
					select: (matches) =>
						match<string | undefined>(matches.at(-1)?.routeId)
							.returnType<keyof typeof StudioArtworkSectionHelp>()
							.with(resolvePath(routeId, "./usage"), () => "usage")
							.with(resolvePath(routeId, "./notes"), () => "notes")
							.with(resolvePath(routeId, "./delete"), () => "delete")
							.otherwise(() => "overview"),
				});
				return (
					<StudioArtworkDetail
						help={StudioArtworkSectionHelp[section]}
						sectionTitle={match(section)
							.with("delete", () => undefined)
							.with("overview", () => "Overview")
							.otherwise((section) => StudioArtworkSectionHelp[section].title)}
						contentMode={section === "usage" ? "scroll" : "viewport"}
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
					>
						<Outlet />
					</StudioArtworkDetail>
				);
			},
		};
	},
);
