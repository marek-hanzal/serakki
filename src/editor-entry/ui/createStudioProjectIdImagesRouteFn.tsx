import { createFileRoute } from "@tanstack/react-router";

import { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdImagesRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/images"
		| "/my/studio/$projectId/images"
		| "/editor-demo/studio/$projectId/images",
) => {
	interface EditorImagesSearch {
		readonly filter?: ImageCatalogFilterSchema.Type;
		readonly query?: string;
	}

	const Route = createFileRoute(routeId)({
		validateSearch: (search): EditorImagesSearch => ({
			filter: ImageCatalogFilterSchema.catch("all").parse(search.filter),
			query: typeof search.query === "string" ? search.query : "",
		}),
	});
	return Route;
};
