import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { RuleSchema } from "~/production-action/schema/RuleSchema";

/** One finite active-time countdown to item termination. */
export const LifetimeSchema = z
	.object({
		durationMs: TimeSchema.min(100),
		enable: z.boolean().default(true),
		rules: z.array(RuleSchema).default([]),
	})
	.strict()
	.meta({
		id: "LifetimeSchema",
		description: "A finite item lifetime with independent initial status and rules.",
	});
export type LifetimeSchema = typeof LifetimeSchema;
export namespace LifetimeSchema {
	export type Type = z.infer<LifetimeSchema>;
}
