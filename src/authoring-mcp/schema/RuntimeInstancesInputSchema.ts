import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

export const RuntimeInstancesInputSchema = z
	.object({
		itemIds: z
			.array(IdSchema)
			.min(1)
			.max(200)
			.optional()
			.describe("Exact live identities; missing identities are reported separately."),
		itemUid: IdSchema.optional(),
		space: NonNegativeIntegerSchema.optional().describe(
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
