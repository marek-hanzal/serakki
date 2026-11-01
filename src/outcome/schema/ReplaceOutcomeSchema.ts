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
			"Replace exact Self in place, retaining identity and Inventory bindings; initializes the new definition's schedule and transfers Counter values by technical name. Owned Production state blocks replacement.",
	});
export type ReplaceOutcomeSchema = typeof ReplaceOutcomeSchema;
export namespace ReplaceOutcomeSchema {
	export type Type = z.infer<ReplaceOutcomeSchema>;
}
