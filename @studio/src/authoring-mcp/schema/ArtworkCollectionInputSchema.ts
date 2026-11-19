import { CollectionPageTokenSchema } from "~studio/authoring-mcp/schema/CollectionPageTokenSchema";
import { z } from "zod";

import { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";

export const ArtworkCollectionInputSchema = z
	.object({
		token: CollectionPageTokenSchema,
		filter: ArtworkCollectionFilterSchema.default("all").describe(
			"Studio usage filter: all, unused, or an exact Material map channel. Albedo selects base Artwork; thickness selects the Translucency thickness map. Assignments count even at zero strength or on Materials not used by Items.",
		),
		page: z.number().int().min(1).default(1).describe("One-based page number."),
		limit: z
			.number()
			.int()
			.min(1)
			.max(100)
			.default(25)
			.describe("Maximum artwork per page; defaults to 25 and is capped at 100."),
		query: z.string().optional().describe("Optional fuzzy search across artwork IDs."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:artwork-collection-input",
		title: "Artwork collection tool input",
		description: "Pagination, usage filtering, and search for Artwork resources.",
	});

export type ArtworkCollectionInputSchema = typeof ArtworkCollectionInputSchema;

export namespace ArtworkCollectionInputSchema {
	export type Type = z.output<ArtworkCollectionInputSchema>;
}
