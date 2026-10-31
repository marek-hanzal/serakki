import { z } from "zod";
import { LineReferencesSchema } from "~/production-line/schema/LineReferencesSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";

/** Repeated active-time admission of weighted interval lines. */
export const IntervalSchema = z
	.object({
		intervalMs: TimeSchema.min(100),
		lines: LineReferencesSchema
			.default([])
			.describe("Line definitions eligible at each pulse, without an additional work delay."),
	})
	.strict()
	.meta({
		id: "IntervalSchema",
		description: "A recurring item interval; its lines own admission rules.",
	});
export type IntervalSchema = typeof IntervalSchema;
export namespace IntervalSchema {
	export type Type = z.infer<IntervalSchema>;
}
