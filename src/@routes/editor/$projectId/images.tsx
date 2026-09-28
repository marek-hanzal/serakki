import { createFileRoute } from "@tanstack/react-router";

import { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";

interface EditorImagesSearch {
	readonly filter?: ImageCatalogFilterSchema.Type;
	readonly query?: string;
}

export const Route = createFileRoute("/editor/$projectId/images")({
	validateSearch: (search): EditorImagesSearch => ({
		filter: ImageCatalogFilterSchema.catch("all").parse(search.filter),
		query: typeof search.query === "string" ? search.query : "",
	}),
});
