import { OutcomeSequenceSchema } from "./OutcomeSequenceSchema";
import { z } from "zod";
import { OutcomeRollsSchema } from "./OutcomeRollsSchema";
import { WeightedOutcomesSchema } from "./WeightedOutcomesSchema";

/** One executable Outcome block or a weighted choice of blocks. */
export const OutcomePlanSchema = z
	.discriminatedUnion("type", [
		OutcomeSequenceSchema,
		OutcomeRollsSchema,
		WeightedOutcomesSchema,
	])
	.meta({
		id: "OutcomePlanSchema",
		description: "Direct outcomes, ordered rolls, or weighted alternative sets.",
	});

export type OutcomePlanSchema = typeof OutcomePlanSchema;

export namespace OutcomePlanSchema {
	export type Type = z.infer<OutcomePlanSchema>;
}
