import { z } from "zod";
import { GraphDiscoveryBoundsSchema } from "~/graph/schema/GraphDiscoveryBoundsSchema";

export const GraphSearchQuerySchema = GraphDiscoveryBoundsSchema.pick({
	limit: true,
	revision: true,
	snapshotId: true,
})
	.extend({
		query: z
			.string()
			.trim()
			.min(1)
			.max(500)
			.describe(
				"Human title, exact node ID or identity, or Item description/keywords; canonical Studio fuzzy search.",
			),
		nodeKinds: z
			.array(
				z.enum([
					"item",
					"space",
					"destination",
					"start",
					"playlist",
					"atmosphere",
					"material",
					"ruleset",
					"condition",
					"influence",
					"counter",
					"move",
				]),
			)
			.max(12)
			.optional(),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:graph-search-input",
		title: "Graph search",
		description:
			"Find titled graph nodes by title or identity, including Item description and keywords, without authored configuration bodies.",
	});
export type GraphSearchQuerySchema = typeof GraphSearchQuerySchema;
export namespace GraphSearchQuerySchema {
	export type Type = z.infer<GraphSearchQuerySchema>;
}
