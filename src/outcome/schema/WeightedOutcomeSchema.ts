import { z } from "zod";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { OutcomeSequenceSchema } from "./OutcomeSequenceSchema";
import { OutcomeRollsSchema } from "./OutcomeRollsSchema";

const weight = PositiveIntegerSchema.default(1).describe(
	"The positive relative weight used to select this outcome set.",
);

/** Selection gates and weight belong to an alternative, independently of its result form. */
export const WeightedOutcomeSchema = z
	.discriminatedUnion("type", [
		OutcomeSequenceSchema.extend({
			weight,
		}),
		OutcomeRollsSchema.extend({
			weight,
		}),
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
