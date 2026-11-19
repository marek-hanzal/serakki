import { z } from "zod";
import { GraphDiscoveryBoundsSchema } from "~studio/graph/schema/GraphDiscoveryBoundsSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { GraphEdgeKindSchema } from "~studio/graph/schema/GraphEdgeKindSchema";

export const GraphConnectionsQuerySchema = GraphDiscoveryBoundsSchema.extend({
	cursor: z.string().min(1).max(128).optional(),
	from: OpaqueIdSchema.describe("Exact root graph node ID."),
	to: OpaqueIdSchema.optional().describe("Optional exact direct counterpart node."),
	direction: z
		.enum([
			"out",
			"in",
			"both",
		])
		.default("both"),
	kinds: z.array(GraphEdgeKindSchema).max(32).optional(),
})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:graph-connections-input",
		title: "Graph connections",
		description:
			"Direct authored relationships of one node, with optional counterpart and compact continuation.",
	});
