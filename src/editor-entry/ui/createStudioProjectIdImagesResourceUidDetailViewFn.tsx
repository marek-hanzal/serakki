import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi, Outlet, useChildMatches, resolvePath } from "@tanstack/react-router";
import { EditorImageSectionHelp } from "~/image-authoring/ui/EditorImageSectionHelp";
import { EditorVisualDetail } from "~/resource-authoring/ui/EditorVisualDetail";

export const createStudioProjectIdImagesResourceUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/$resourceUid/detail"
			| "/my/studio/$projectId/images/$resourceUid/detail"
			| "/editor-demo/studio/$projectId/images/$resourceUid/detail",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				const section = useChildMatches({
					select: (matches) =>
						match<string | undefined>(matches.at(-1)?.routeId)
							.returnType<keyof typeof EditorImageSectionHelp>()
							.with(resolvePath(routeId, "./usage"), () => "usage")
							.with(resolvePath(routeId, "./notes"), () => "notes")
							.with(resolvePath(routeId, "./delete"), () => "delete")
							.otherwise(() => "overview"),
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
	},
);
