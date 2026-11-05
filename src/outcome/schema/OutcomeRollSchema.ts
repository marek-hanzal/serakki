import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RollSchema } from "./RollSchema";

/** One optionally conditional group of ordered rolls, without weighted alternatives. */
export const OutcomeRollSchema = z
	.strictObject({
		type: z.literal("roll"),
		available: IdSchema.optional(),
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
