import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { LineReferencesSchema } from "~/production-line/schema/LineReferencesSchema";

/** One finite active-time countdown to item termination. */
export const LifetimeSchema = z
	.object({
		durationMs: TimeSchema.min(100),
		lines: LineReferencesSchema
			.default([])
			.describe(
				"Line definitions eligible when this lifetime ends, without an additional work delay.",
			),
	})
	.strict()
	.meta({
		id: "LifetimeSchema",
		description: "One finite lifetime and its eligible ending Lines.",
	});
export type LifetimeSchema = typeof LifetimeSchema;
export namespace LifetimeSchema {
	export type Type = z.infer<LifetimeSchema>;
}
