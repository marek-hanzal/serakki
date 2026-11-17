import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioImageDeleteSection } from "~/image-authoring/ui/StudioImageDeleteSection";

export const createStudioProjectIdImagesResourceUidDetailDeleteViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/images/$resourceUid/detail/delete"
			| "/studio-demo/studio/$projectId/images/$resourceUid/detail/delete",
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				// The shared Artwork/Image resource route widens inherited search types.
				// Read the Image catalog's exact filter contract from its owner.
				const search = getRouteApi(
					routeId === "/desktop/studio/$projectId/images/$resourceUid/detail/delete"
						? "/desktop/studio/$projectId/images"
						: "/studio-demo/studio/$projectId/images",
				).useSearch();
				return (
					<StudioImageDeleteSection
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
					/>
				);
			},
		};
	},
);
