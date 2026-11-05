import { z } from "zod";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";
import { RollSchema } from "./RollSchema";

/** One gated group of ordered rolls, without weighted alternatives. */
export const OutcomeRollSchema = z
	.strictObject({
		type: z.literal("roll"),
		...OutcomeConditionsSchema.shape,
		roll: z
			.tuple(
				[
					RollSchema,
				],
				RollSchema,
			)
			.describe("One or more ordered groups, each sharing one probability check."),
	})
	.meta({
		id: "OutcomeRollSchema",
		description: "Ordered rolls without alternative sets.",
	});
export type OutcomeRollSchema = typeof OutcomeRollSchema;
export namespace OutcomeRollSchema {
	export type Type = z.infer<OutcomeRollSchema>;
}
