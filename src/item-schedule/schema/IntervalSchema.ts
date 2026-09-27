import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { RuleSchema } from "~/production-action/schema/RuleSchema";

/** Repeated active-time admission of weighted interval lines. */
export const IntervalSchema = z
	.object({
		intervalMs: TimeSchema.min(100),
		enable: z.boolean().default(true),
		rules: z.array(RuleSchema).default([]),
	})
	.strict()
	.meta({
		id: "IntervalSchema",
		description: "A recurring item interval with independent initial status and rules.",
	});
export type IntervalSchema = typeof IntervalSchema;
export namespace IntervalSchema {
	export type Type = z.infer<IntervalSchema>;
}
