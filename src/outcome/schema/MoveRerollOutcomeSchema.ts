import { z } from "zod";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Clear exact Self's automatic profile; a later ordinary Move chooses again. */
export const MoveRerollOutcomeSchema = z
	.strictObject({
		type: z.literal("move-reroll"),
		...OutcomeConditionsSchema.shape,
	})
	.meta({
		id: "MoveRerollOutcomeSchema",
		description:
			"Clear exact Self's automatic Move profile in authored order without taking a step or changing other random streams. The next Move may select the same profile.",
	});
export type MoveRerollOutcomeSchema = typeof MoveRerollOutcomeSchema;
export namespace MoveRerollOutcomeSchema {
	export type Type = z.infer<MoveRerollOutcomeSchema>;
}
