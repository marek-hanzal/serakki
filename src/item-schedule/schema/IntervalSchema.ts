import { z } from "zod";
import { LineReferencesSchema } from "~/production-line/schema/LineReferencesSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";

/** One atomic weighted Line attempt at each active-time pulse. */
export const IntervalSchema = z
	.object({
		intervalMs: TimeSchema.min(100),
		lines: LineReferencesSchema.default([]).describe(
			"Local Line definitions eligible at each pulse. Item and Space timers select ready Lines and pay immediate Board inputs atomically.",
		),
	})
	.strict()
	.meta({
		id: "IntervalSchema",
		description: "A recurring interval with immediate Line attempts and no work queue.",
	});
export type IntervalSchema = typeof IntervalSchema;
export namespace IntervalSchema {
	export type Type = z.infer<IntervalSchema>;
}
