import { z } from "zod";
import { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";

const intervalMs = TimeSchema.min(100);
const [sequence, rolls, sets] = DirectOutcomePlanSchema.options;

/** One atomic attempt at each active-time pulse. */
export const IntervalSchema = z
	.union([
		sequence.extend({
			intervalMs,
		}),
		rolls.extend({
			intervalMs,
		}),
		sets.extend({
			intervalMs,
		}),
		z.strictObject({
			type: z.never().optional(),
			intervalMs,
			lines: WeightedLinesSchema.default([]).describe(
				"Owned weighted Lines eligible at each pulse. Item and Space timers select ready Lines and pay immediate Board inputs atomically.",
			),
		}),
	])
	.meta({
		id: "IntervalSchema",
		description: "A recurring interval with direct Outcomes or a weighted Line pool.",
	});
export type IntervalSchema = typeof IntervalSchema;
export namespace IntervalSchema {
	export type Type = z.infer<IntervalSchema>;
}
