import { z } from "zod";
import { GraphDiscoveryBoundsSchema } from "~studio/graph/schema/GraphDiscoveryBoundsSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

export const GraphFlowQuerySchema = GraphDiscoveryBoundsSchema.extend({
	limit: GraphDiscoveryBoundsSchema.shape.limit.removeDefault().default(5),
	from: OpaqueIdSchema,
	to: OpaqueIdSchema,
	operationKinds: z
		.array(
			z.enum([
				"line",
				"interaction",
				"interaction-branch",
				"interval",
			]),
		)
		.max(6)
		.optional(),
	maxDepth: z
		.number()
		.int()
		.min(1)
		.max(12)
		.default(5)
		.describe("Maximum authored operation steps per flow."),
})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:graph-flow-input",
		title: "Graph flow",
		description:
			"Directed simple paths through authored operations with factual rule and stochastic evidence; no gameplay evaluation.",
	});
export type GraphFlowQuerySchema = typeof GraphFlowQuerySchema;
export namespace GraphFlowQuerySchema {
	export type Type = z.infer<GraphFlowQuerySchema>;
}
