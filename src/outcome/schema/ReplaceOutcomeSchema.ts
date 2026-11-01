import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";
export const ReplaceOutcomeSchema = z
	.object({
		type: z.literal("replace"),
		itemUid: IdSchema,
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "ReplaceOutcomeSchema",
		description:
			"Remove exact Board Self through ordinary ownership cleanup and create a fresh independent Item at its released cell. Nothing transfers, even for the same definition. Cleanup and exact placement must all succeed atomically. Later Self operations retain the retired original identity and do nothing.",
	});
export type ReplaceOutcomeSchema = typeof ReplaceOutcomeSchema;
export namespace ReplaceOutcomeSchema {
	export type Type = z.infer<ReplaceOutcomeSchema>;
}
