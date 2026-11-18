import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

export const GraphOperationReadSchema = z
	.object({
		revision: z.number().int().nonnegative(),
		snapshotId: OpaqueIdSchema,
		operationIds: z
			.array(OpaqueIdSchema)
			.min(1)
			.max(20)
			.describe("Opaque operation references returned by discovery for this exact snapshot."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:graph-operations-json-input",
		title: "Graph operation detail",
		description:
			"Read exact canonical operations from the revision and snapshot selected during discovery.",
	});
export type GraphOperationReadSchema = typeof GraphOperationReadSchema;
export namespace GraphOperationReadSchema {
	export type Type = z.infer<GraphOperationReadSchema>;
}
