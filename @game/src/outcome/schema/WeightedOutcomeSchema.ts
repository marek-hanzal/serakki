import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { OutcomeSequenceSchema } from "./OutcomeSequenceSchema";
import { OutcomeRollsSchema } from "./OutcomeRollsSchema";

const weight = PositiveIntegerSchema.max(128)
	.default(1)
	.describe(
		"Relative chance of choosing this set among the eligible sets: weight 3 is three times as likely as weight 1, and only one set is chosen.",
	);
const available = IdSchema.optional().describe(
	"Optional owner-local Condition required for this set to take part in weighted selection; omission keeps it always available.",
);
const WeightedOutcomeSequenceSchema = OutcomeSequenceSchema.extend({
	available,
	weight,
}).meta({
	id: "WeightedOutcomeSequenceSchema",
});
const WeightedOutcomeRollsSchema = OutcomeRollsSchema.extend({
	available,
	weight,
}).meta({
	id: "WeightedOutcomeRollsSchema",
});

/** Selection gates and weight belong to an alternative, independently of its result form. */
export const WeightedOutcomeSchema = z
	.discriminatedUnion("type", [
		WeightedOutcomeSequenceSchema,
		WeightedOutcomeRollsSchema,
	])
	.meta({
		id: "WeightedOutcomeSchema",
		description:
			"One optionally conditional weighted alternative containing direct outcomes or ordered rolls.",
	});
