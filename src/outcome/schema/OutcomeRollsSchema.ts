import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeRollSchema } from "./OutcomeRollSchema";

/** One optionally conditional group of ordered rolls, without weighted alternatives. */
export const OutcomeRollsSchema = z
	.strictObject({
		type: z.literal("roll"),
		available: IdSchema.optional(),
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
