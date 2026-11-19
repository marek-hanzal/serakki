import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

import { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdArtworkRouteFn = (
	routeId: StudioFileRouteId<
		"/desktop/studio/$projectId/artwork" | "/studio-demo/studio/$projectId/artwork"
	>,
) => {
	interface StudioArtworkSearch {
		readonly filter?: ArtworkCatalogFilterSchema.Type;
		readonly query?: string;
	}

	const Route = createFileRoute(routeId)({
		validateSearch: (search): StudioArtworkSearch => ({
			filter: ArtworkCatalogFilterSchema.catch("all").parse(search.filter),
			query: typeof search.query === "string" ? search.query : "",
		}),
	});
	return Route;
};
