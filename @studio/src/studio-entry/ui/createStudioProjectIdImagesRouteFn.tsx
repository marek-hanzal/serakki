import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

import { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdImagesRouteFn = (
	routeId: StudioFileRouteId<
		"/desktop/studio/$projectId/images" | "/studio-demo/studio/$projectId/images"
	>,
) => {
	interface StudioImagesSearch {
		readonly filter?: ImageCatalogFilterSchema.Type;
		readonly query?: string;
	}

	const Route = createFileRoute(routeId)({
		validateSearch: (search): StudioImagesSearch => ({
			filter: ImageCatalogFilterSchema.catch("all").parse(search.filter),
			query: typeof search.query === "string" ? search.query : "",
		}),
	});
	return Route;
};
