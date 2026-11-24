import { createFileRoute } from "@tanstack/react-router";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";

const VisualTypeSchema = ResourceTypeSchema.extract([
	"artwork",
	"image",
]);

interface StudioVisualSearch {
	/** Image libraries read only `all` and `unused`; Artwork also filters by Material map. */
	readonly filter?: ArtworkCollectionFilterSchema.Type;
}

export const Route = createFileRoute("/_app/studio/$projectId/visual/$visualType")({
	params: {
		parse: ({ visualType }) => ({
			visualType: VisualTypeSchema.parse(visualType),
		}),
		stringify: ({ visualType }) => ({
			visualType,
		}),
	},
	validateSearch: (search): StudioVisualSearch => ({
		filter: ArtworkCollectionFilterSchema.catch("all").parse(search.filter),
	}),
});
