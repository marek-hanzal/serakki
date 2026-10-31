import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Suspend the exact outcome owner beneath one fresh form. */
export const StackOutcomeSchema = z
	.object({
		type: z.literal("stack"),
		itemUid: IdSchema.describe("The Item definition of the fresh active form."),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "StackOutcomeSchema",
		description:
			"Preserve the exact owner and its state as a sleeping predecessor; create a fresh active form at its current location. The stack has at most 64 forms including the active top.",
	});

export type StackOutcomeSchema = typeof StackOutcomeSchema;
export namespace StackOutcomeSchema {
	export type Type = z.infer<StackOutcomeSchema>;
}
