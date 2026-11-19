import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GraphDiscoveryBoundsSchema } from "~studio/graph/schema/GraphDiscoveryBoundsSchema";

export const GraphAuditQuerySchema = GraphDiscoveryBoundsSchema.extend({
	audit: z.enum([
		"dangling",
		"no-producer",
		"no-usage",
		"no-behavior",
		"source-only",
		"reference-only",
	]),

	mode: z
		.enum([
			"list",
			"count",
		])
		.default("list"),
	itemUids: z
		.array(IdSchema)
		.min(1)
		.max(50)
		.optional()
		.describe(
			"Optional 1–50 exact authored Item UIDs. An empty list is invalid; duplicates are ignored, and unknown UIDs fail the query. Omit for the whole project.",
		),
	cursor: z.string().min(1).max(128).optional(),
})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:graph-audit-input",
		title: "Graph audit",
		description:
			"Snapshot-native authored item facts with exact operation references and pinned continuation. No gameplay rule evaluation or design judgement.",
	});
export type GraphAuditQuerySchema = typeof GraphAuditQuerySchema;
export namespace GraphAuditQuerySchema {
	export type Type = z.infer<GraphAuditQuerySchema>;
}
