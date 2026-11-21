import { createFileRoute } from "@tanstack/react-router";
import { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";

interface StudioImagesSearch {
	readonly filter?: ImageCatalogFilterSchema.Type;
	readonly query?: string;
}

export const Route = createFileRoute("/_app/studio/$projectId/images")({
	validateSearch: (search): StudioImagesSearch => ({
		filter: ImageCatalogFilterSchema.catch("all").parse(search.filter),
		query: typeof search.query === "string" ? search.query : "",
	}),
});
