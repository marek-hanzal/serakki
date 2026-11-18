import { z } from "zod";

import { OutcomeSchema } from "./OutcomeSchema";

/**
 * One probability check shared by an ordered group of outcomes.
 */
export const OutcomeRollSchema = z
	.object({
		chance: z
			.number()
			.min(0)
			.max(1)
			.default(1)
			.describe(
				"Probability shared by all outcomes, from 0 to 1 inclusive. One always passes without drawing randomness.",
			),
		outcome: z
			.tuple(
				[
					OutcomeSchema,
				],
				OutcomeSchema,
			)
			.describe("One or more outcomes emitted when this roll succeeds."),
	})
	.strict()
	.meta({
		id: "OutcomeRollSchema",
		description: "An ordered group of outcomes sharing one probability check.",
	});

export type OutcomeRollSchema = typeof OutcomeRollSchema;

export namespace OutcomeRollSchema {
	export type Type = z.infer<OutcomeRollSchema>;
}
