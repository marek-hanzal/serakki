import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
export const ReplaceOutcomeSchema = z
	.object({
		type: z.literal("replace"),
		available: OutcomeAvailableSchema,
		itemUid: IdSchema.describe(
			"Item created in Self's exact cell after Self is removed; Work and Inventory rooms use ordinary removal cleanup, and later Self operations keep the retired original ID and do nothing.",
		),
	})
	.strict()
	.meta({
		id: "ReplaceOutcomeSchema",
		description:
			"Remove exact Board Self through ordinary ownership cleanup and create a fresh independent Item at its released cell. Nothing transfers implicitly, even for the same definition. A later explicit Counter Transfer in this plan can initialize its exact successor from the live pre-removal Self. Cleanup and exact placement must all succeed atomically. Later Self operations retain the retired original identity and do nothing.",
	});
