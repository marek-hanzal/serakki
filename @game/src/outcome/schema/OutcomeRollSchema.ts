import { z } from "zod";

import { OutcomeSchema } from "./OutcomeSchema";

/**
 * One probability check shared by an ordered group of outcomes.
 */
export const OutcomeRollSchema = z
	.object({
		chance: z
			.int()
			.min(0)
			.max(100)
			.default(100)
			.describe(
				"Whole percentage chance shared by all outcomes of this roll: 0 always skips and 100 always passes without drawing randomness; each outcome can still be skipped by its own Condition.",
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
