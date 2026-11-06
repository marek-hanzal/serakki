import { z } from "zod";
import { OutcomeRollSchema } from "./OutcomeRollSchema";

/** Ordered rolls evaluated together. */
export const OutcomeRollsSchema = z
	.strictObject({
		type: z.literal("roll"),
		roll: z
			.tuple(
				[
					OutcomeRollSchema,
				],
				OutcomeRollSchema,
			)
			.describe("One or more ordered groups, each sharing one probability check."),
	})
	.meta({
		id: "OutcomeRollsSchema",
		description: "Ordered rolls without alternative sets.",
	});
export type OutcomeRollsSchema = typeof OutcomeRollsSchema;
export namespace OutcomeRollsSchema {
	export type Type = z.infer<OutcomeRollsSchema>;
}
