import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioImageDeleteSection } from "~studio/image-authoring/ui/StudioImageDeleteSection";

export const createStudioProjectIdImagesResourceUidDetailDeleteViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/images/$resourceUid/detail/delete"
			| "/studio-demo/studio/$projectId/images/$resourceUid/detail/delete"
		>,
		catalogRouteId: StudioFileRouteId<
			"/desktop/studio/$projectId/images" | "/studio-demo/studio/$projectId/images"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid } = getRouteApi(routeId).useParams();
				// The shared Artwork/Image resource route widens inherited search types.
				// Read the Image catalog's exact filter contract from its owner.
				const search = getRouteApi(catalogRouteId).useSearch();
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
