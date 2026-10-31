import { z } from "zod";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Retire the exact outcome owner and restore its immediate sleeping predecessor. */
export const RestoreOutcomeSchema = z
	.object({
		type: z.literal("restore"),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "RestoreOutcomeSchema",
		description:
			"Retire the exact owner and restore its immediate predecessor with preserved state at the active form's current location. With no predecessor, remove the owner and free its place.",
	});

export type RestoreOutcomeSchema = typeof RestoreOutcomeSchema;
export namespace RestoreOutcomeSchema {
	export type Type = z.infer<RestoreOutcomeSchema>;
}
