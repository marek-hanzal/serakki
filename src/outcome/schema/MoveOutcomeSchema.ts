import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Advance actual Self toward a selector or wander by one neighboring step/contact. */
export const MoveOutcomeSchema = z
	.object({
		type: z.literal("move"),
		target: SelectorSchema.optional().describe(
			"When Self has no locked destination, lock this target selector. Omission locks Wander. Each step searches Self's exact Space again.",
		),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "MoveOutcomeSchema",
		description:
			"Advance actual Self by at most one legal neighboring step or ordinary Apply/Receive contact. The first Move locks its optional target selector or Wander until Move Reroll; each step resolves a live matching Item anew. A live blocked Move blocks its owning attempt; retired Self is a no-op.",
	});
export type MoveOutcomeSchema = typeof MoveOutcomeSchema;
export namespace MoveOutcomeSchema {
	export type Type = z.infer<MoveOutcomeSchema>;
}
