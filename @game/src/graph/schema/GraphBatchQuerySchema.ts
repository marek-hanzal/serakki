import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

/** Queries are admitted separately so one malformed query does not discard its siblings. */
export const GraphBatchQuerySchema = z
	.object({
		revision: z.number().int().nonnegative().optional(),
		snapshotId: OpaqueIdSchema.optional(),
		queries: z
			.array(
				z
					.object({
						id: OpaqueIdSchema,
						query: z.looseObject({}).meta({
							// Spell the open object explicitly for MCP clients instead of Zod's empty schema.
							additionalProperties: true,
							description:
								"A focused query object with kind search, connections, operations, path, flow, traverse or audit and the corresponding fields from graph_schema_json.querySchema. Invalid query fields report per-entry errors without discarding valid siblings.",
						}),
					})
					.strict(),
			)
			.min(1)
			.max(8),
	})
	.strict()
	.superRefine((input, context) => {
		const ids = new Set<string>();
		for (const [index, query] of input.queries.entries()) {
			if (ids.has(query.id))
				context.addIssue({
					code: "custom",
					path: [
						"queries",
						index,
						"id",
					],
					message: "Batch query IDs must be unique.",
				});
			ids.add(query.id);
		}
	})
	.meta({
		"x-serakki-canonical-validation": [
			"unique-query-ids",
		],
		$id: "urn:serakki:schema:mcp:graph-batch-input",
		title: "Graph discovery batch",
		description:
			"Up to eight independently admitted discovery queries over one captured immutable snapshot.",
	});
export type GraphBatchQuerySchema = typeof GraphBatchQuerySchema;
export namespace GraphBatchQuerySchema {
	export type Type = z.infer<GraphBatchQuerySchema>;
}
