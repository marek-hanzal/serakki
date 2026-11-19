import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi, Outlet, useChildMatches, resolvePath } from "@tanstack/react-router";
import { StudioImageSectionHelp } from "~studio/image-authoring/ui/StudioImageSectionHelp";
import { StudioVisualDetail } from "~studio/resource-authoring/ui/StudioVisualDetail";

export const createStudioProjectIdImagesResourceUidDetailViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/images/$resourceUid/detail"
			| "/studio-demo/studio/$projectId/images/$resourceUid/detail"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				const section = useChildMatches({
					select: (matches) =>
						match<string | undefined>(matches.at(-1)?.routeId)
							.returnType<keyof typeof StudioImageSectionHelp>()
							.with(resolvePath(routeId, "./usage"), () => "usage")
							.with(resolvePath(routeId, "./notes"), () => "notes")
							.with(resolvePath(routeId, "./delete"), () => "delete")
							.otherwise(() => "overview"),
				});
				return (
					<StudioVisualDetail
						type="image"
						help={StudioImageSectionHelp[section]}
						sectionTitle={match(section)
							.with("delete", () => undefined)
							.with("overview", () => "Overview")
							.otherwise((section) => StudioImageSectionHelp[section].title)}
						contentMode={section === "usage" ? "scroll" : "viewport"}
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
					>
						<Outlet />
					</StudioVisualDetail>
				);
			},
		};
	},
);
