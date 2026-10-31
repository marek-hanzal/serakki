import { z } from "zod";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Removes the exact Outcome owner without selecting another Item or running ending actions. */
export const RemoveOutcomeSchema = z
	.object({
		type: z.literal("remove"),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "RemoveOutcomeSchema",
		description:
			"Remove the exact Outcome owner and its owned state. Return reservations and buffered materials strictly; insufficient capacity blocks the entire operation.",
	});

export type RemoveOutcomeSchema = typeof RemoveOutcomeSchema;
export namespace RemoveOutcomeSchema {
	export type Type = z.infer<RemoveOutcomeSchema>;
}
