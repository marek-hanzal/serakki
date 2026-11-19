import { CollectionPageTokenSchema } from "~studio/authoring-mcp/schema/CollectionPageTokenSchema";
import { z } from "zod";

/** Typed audio library selection, pagination and fuzzy search. */
export const AudioCollectionInputSchema = z
	.object({
		token: CollectionPageTokenSchema,
		type: z.enum([
			"music",
			"sfx",
		]),
		page: z.number().int().min(1).default(1).describe("One-based page number."),
		limit: z.number().int().min(1).max(100).default(25).describe("Maximum resources per page."),
		query: z
			.string()
			.optional()
			.describe("Optional Studio fuzzy search across audio UIDs and titles."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:audio-collection-input",
		title: "Audio collection tool input",
		description: "Pagination and fuzzy search for Music or SFX resources.",
	});

export type AudioCollectionInputSchema = typeof AudioCollectionInputSchema;
export namespace AudioCollectionInputSchema {
	export type Type = z.output<AudioCollectionInputSchema>;
}
