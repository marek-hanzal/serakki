import { createFileRoute } from "@tanstack/react-router";
import { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";

interface StudioImagesSearch {
	readonly filter?: ImageCatalogFilterSchema.Type;
}

export const Route = createFileRoute("/_app/studio/$projectId/images")({
	validateSearch: (search): StudioImagesSearch => ({
		filter: ImageCatalogFilterSchema.catch("all").parse(search.filter),
	}),
});
