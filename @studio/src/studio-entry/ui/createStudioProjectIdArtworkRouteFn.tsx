import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";

import { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdArtworkRouteFn = (
	routeId: StudioFileRouteId<
		"/_app/studio/$projectId/artwork" | "/studio-demo/studio/$projectId/artwork"
	>,
) => {
	interface StudioArtworkSearch {
		readonly filter?: ArtworkCollectionFilterSchema.Type;
		readonly query?: string;
	}

	const Route = createFileRoute(routeId)({
		validateSearch: (search): StudioArtworkSearch => ({
			filter: ArtworkCollectionFilterSchema.catch("all").parse(search.filter),
			query: typeof search.query === "string" ? search.query : "",
		}),
	});
	return Route;
};
