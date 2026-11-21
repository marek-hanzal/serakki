import { createFileRoute } from "@tanstack/react-router";
import { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";

interface StudioArtworkSearch {
	readonly filter?: ArtworkCollectionFilterSchema.Type;
	readonly query?: string;
}

export const Route = createFileRoute("/_app/studio/$projectId/artwork")({
	validateSearch: (search): StudioArtworkSearch => ({
		filter: ArtworkCollectionFilterSchema.catch("all").parse(search.filter),
		query: typeof search.query === "string" ? search.query : "",
	}),
});
