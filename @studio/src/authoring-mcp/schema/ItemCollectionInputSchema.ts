import { CollectionPageTokenSchema } from "~studio/authoring-mcp/schema/CollectionPageTokenSchema";
import { z } from "zod";

export const ItemCollectionInputSchema = z
	.object({
		token: CollectionPageTokenSchema,
		response: z
			.enum([
				"compact",
				"full",
			])
			.default("compact")
			.describe(
				"compact returns identities and callable reads once in structuredContent; full includes selection facts, description previews and text calls.",
			),
		page: z.number().int().min(1).default(1).describe("One-based page number."),
		limit: z
			.number()
			.int()
			.min(1)
			.max(100)
			.default(25)
			.describe("Maximum items per page; defaults to 25 and is capped at 100."),
		query: z
			.string()
			.optional()
			.describe("Optional fuzzy search across item title, ID, description, and keywords."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-collection-input",
		title: "Item collection tool input",
		description: "Pagination, filtering, and search for the item collection tool.",
	});

export type ItemCollectionInputSchema = typeof ItemCollectionInputSchema;

export namespace ItemCollectionInputSchema {
	export type Type = z.output<ItemCollectionInputSchema>;
}
