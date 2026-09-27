import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";

/** Repeated active-time admission of weighted interval lines. */
export const IntervalSchema = z
	.object({
		intervalMs: TimeSchema.min(100),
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
