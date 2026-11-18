import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { OutcomeSequenceSchema } from "./OutcomeSequenceSchema";
import { OutcomeRollsSchema } from "./OutcomeRollsSchema";

const weight = PositiveIntegerSchema.default(1).describe(
	"The positive relative weight used to select this outcome set.",
);
const available = IdSchema.optional().describe(
	"Optional owner-local Condition required for this alternative before weighted selection.",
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
export type WeightedOutcomeSchema = typeof WeightedOutcomeSchema;
export namespace WeightedOutcomeSchema {
	export type Type = z.infer<WeightedOutcomeSchema>;
}
