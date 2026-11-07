import { z } from "zod";
import { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";

const uid = IdSchema.regex(
	/^(?!__proto__$)/u,
	"Interval UID cannot be __proto__ because save parsing discards that key.",
);
const intervalMs = TimeSchema.min(100);
const [sequence, rolls, sets] = DirectOutcomePlanSchema.options;

/** One atomic attempt at each active-time pulse. */
export const IntervalSchema = z
	.union([
		sequence.extend({
			uid,
			intervalMs,
		}),
		rolls.extend({
			uid,
			intervalMs,
		}),
		sets.extend({
			uid,
			intervalMs,
		}),
		z.strictObject({
			type: z.never().optional(),
			uid,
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
