import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const RuntimeInstancesInputSchema = z
	.object({
		itemIds: z
			.array(RuntimeIdSchema)
			.min(1)
			.max(200)
			.optional()
			.describe("Exact live identities; missing identities are reported separately."),
		itemUid: IdSchema.optional(),
		itemUids: z
			.array(IdSchema)
			.min(1)
			.max(200)
			.optional()
			.describe(
				"Match any of these definition UIDs; intersects itemUid, itemIds and space when supplied.",
			),
		space: RuntimeIdSchema.optional().describe(
			"Only items currently on the Board in this Space; excludes held, delivery and terminal locations.",
		),
	})
	.strict()
	.meta({
		id: "RuntimeInstancesInputSchema",
		description:
			"Intersect optional identity, definition and Board Space filters; omitted filters read all live instances.",
	});
export type RuntimeInstancesInputSchema = typeof RuntimeInstancesInputSchema;
export namespace RuntimeInstancesInputSchema {
	export type Type = z.infer<RuntimeInstancesInputSchema>;
}
