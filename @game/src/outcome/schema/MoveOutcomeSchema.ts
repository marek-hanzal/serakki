import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Advance actual Self toward a selector or wander by one neighboring step/contact. */
export const MoveOutcomeSchema = z
	.object({
		type: z.literal("move"),
		available: OutcomeAvailableSchema,
		target: SelectorSchema.optional().describe(
			"Nearest reachable matching Item in Self's exact Space, searched anew by each Move; contact uses ordinary Apply/Receive, Self waits beside a target without a matching interaction, and omission means Wander.",
		),
	})
	.strict()
	.meta({
		id: "MoveOutcomeSchema",
		description:
			"Advance actual Self by at most one legal neighboring step or ordinary Apply/Receive contact. Every invocation uses its authored target selector or Wander and resolves a live matching Item anew. A live blocked Move blocks its owning attempt; retired Self is a no-op.",
	});
