import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Advance actual Self toward a selector or wander by one neighboring step/contact. */
export const MoveOutcomeSchema = z
	.object({
		type: z.literal("move"),
		target: SelectorSchema.optional().describe(
			"The target selector for this Move invocation. Omission means Wander. Each targeted Move searches Self's exact Space anew for the nearest reachable matching Board Item.",
		),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "MoveOutcomeSchema",
		description:
			"Advance actual Self by at most one legal neighboring step or ordinary Apply/Receive contact. Every invocation uses its authored target selector or Wander and resolves a live matching Item anew. A live blocked Move blocks its owning attempt; retired Self is a no-op.",
	});
export type MoveOutcomeSchema = typeof MoveOutcomeSchema;
export namespace MoveOutcomeSchema {
	export type Type = z.infer<MoveOutcomeSchema>;
}
