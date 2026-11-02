import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { LineReferencesSchema } from "~/production-line/schema/LineReferencesSchema";

/** One active-time countdown that attempts a Line once, without implicit removal. */
export const LifetimeSchema = z
	.object({
		durationMs: TimeSchema.min(100),
		lines: LineReferencesSchema.default([]).describe(
			"Local Line definitions eligible when this lifetime ends. Item and Space timers select ready Lines and pay immediate Board inputs atomically.",
		),
	})
	.strict()
	.meta({
		id: "LifetimeSchema",
		description: "One active-time countdown and its one-shot Line pool.",
	});
export type LifetimeSchema = typeof LifetimeSchema;
export namespace LifetimeSchema {
	export type Type = z.infer<LifetimeSchema>;
}
