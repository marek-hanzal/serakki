import { z } from "zod";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Clear exact Self's movement destination; a later ordinary Move chooses again. */
export const MoveRerollOutcomeSchema = z
	.strictObject({
		type: z.literal("move-reroll"),
		...OutcomeConditionsSchema.shape,
	})
	.meta({
		id: "MoveRerollOutcomeSchema",
		description:
			"Clear exact Self's movement destination lock in authored order without taking a step or changing other random streams. The next Move locks its authored Target or Wander destination.",
	});
export type MoveRerollOutcomeSchema = typeof MoveRerollOutcomeSchema;
export namespace MoveRerollOutcomeSchema {
	export type Type = z.infer<MoveRerollOutcomeSchema>;
}
