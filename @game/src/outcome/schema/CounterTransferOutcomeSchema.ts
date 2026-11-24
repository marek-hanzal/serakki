import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const CounterTransferOutcomeSchema = z
	.strictObject({
		type: z.literal("counter-transfer"),
		counterUid: IdSchema.describe(
			"Counter whose value and bounds pass from Self to its exact successor after Replace in this plan; a missing source Counter does nothing.",
		),
		available: OutcomeAvailableSchema,
	})
	.meta({
		id: "CounterTransferOutcomeSchema",
		description:
			"Copy one Counter's value and bounds from exact Self immediately before its successful Replace to that replacement, within this plan only. No prior Replace or missing source Counter is a no-op. Other Self operations retain their original identity.",
	});
