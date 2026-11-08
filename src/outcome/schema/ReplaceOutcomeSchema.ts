import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
export const ReplaceOutcomeSchema = z
	.object({
		type: z.literal("replace"),
		available: IdSchema.optional(),
		itemUid: IdSchema,
	})
	.strict()
	.meta({
		id: "ReplaceOutcomeSchema",
		description:
			"Remove exact Board Self through ordinary ownership cleanup and create a fresh independent Item at its released cell. Nothing transfers implicitly, even for the same definition. A later explicit Counter Transfer in this plan can initialize its exact successor from the live pre-removal Self. Cleanup and exact placement must all succeed atomically. Later Self operations retain the retired original identity and do nothing.",
	});
export type ReplaceOutcomeSchema = typeof ReplaceOutcomeSchema;
export namespace ReplaceOutcomeSchema {
	export type Type = z.infer<ReplaceOutcomeSchema>;
}
