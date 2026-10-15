import { createFileRoute } from "@tanstack/react-router";

import { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdArtworkRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/artwork"
		| "/my/studio/$projectId/artwork"
		| "/editor-demo/studio/$projectId/artwork",
) => {
	interface EditorArtworkSearch {
		readonly filter?: ArtworkCatalogFilterSchema.Type;
		readonly query?: string;
	}

	const Route = createFileRoute(routeId)({
		validateSearch: (search): EditorArtworkSearch => ({
			filter: ArtworkCatalogFilterSchema.catch("all").parse(search.filter),
			query: typeof search.query === "string" ? search.query : "",
		}),
	});
	return Route;
};
