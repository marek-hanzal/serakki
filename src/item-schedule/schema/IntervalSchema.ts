import { z } from "zod";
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
	.discriminatedUnion("type", [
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
	])
	.meta({
		id: "IntervalSchema",
		description: "A recurring atomic Outcome plan without recipe inputs or Line selection.",
	});
export type IntervalSchema = typeof IntervalSchema;
export namespace IntervalSchema {
	export type Type = z.infer<IntervalSchema>;
}
