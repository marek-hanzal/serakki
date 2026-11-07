import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";

const uid = IdSchema.regex(
	/^(?!__proto__$)/u,
	"Interval UID cannot be __proto__ because save parsing discards that key.",
);
const header = {
	uid,
	intervalMs: TimeSchema.min(100),
	available: IdSchema.optional().describe(
		"Optional owner-local Condition required at this pulse. Rejection consumes the pulse without pausing the clock.",
	),
};
const [sequence, rolls, sets] = OutcomePlanSchema.options;
const IntervalSequenceSchema = sequence.extend(header).meta({
	id: "IntervalSequenceSchema",
});
const IntervalRollsSchema = rolls.extend(header).meta({
	id: "IntervalRollsSchema",
});
const IntervalSetsSchema = sets.extend(header).meta({
	id: "IntervalSetsSchema",
});

/** One atomic attempt at each active-time pulse. */
export const IntervalSchema = z
	.discriminatedUnion("type", [
		IntervalSequenceSchema,
		IntervalRollsSchema,
		IntervalSetsSchema,
	])
	.meta({
		id: "IntervalSchema",
		description: "A recurring atomic Outcome plan without recipe inputs or Line selection.",
	});
export type IntervalSchema = typeof IntervalSchema;
export namespace IntervalSchema {
	export type Type = z.infer<IntervalSchema>;
}
