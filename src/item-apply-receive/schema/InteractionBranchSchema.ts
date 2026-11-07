import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

const header = {
	available: IdSchema.optional().describe(
		"Optional author-local Condition required with this participant as Self. Rejection blocks the complete interaction.",
	),
};
const [sequence, rolls, sets] = OutcomePlanSchema.options;
const InteractionSequenceSchema = sequence.extend(header).meta({
	id: "InteractionSequenceSchema",
});
const InteractionRollsSchema = rolls.extend(header).meta({
	id: "InteractionRollsSchema",
});
const InteractionSetsSchema = sets.extend(header).meta({
	id: "InteractionSetsSchema",
});

/** The participant owns its attempt gate; the executable plan is shared by all triggers. */
export const InteractionBranchSchema = z
	.discriminatedUnion("type", [
		InteractionSequenceSchema,
		InteractionRollsSchema,
		InteractionSetsSchema,
	])
	.meta({
		id: "InteractionBranchSchema",
		description:
			"One participant's Outcome plan and optional availability gate in an atomic interaction.",
	});
export type InteractionBranchSchema = typeof InteractionBranchSchema;
export namespace InteractionBranchSchema {
	export type Type = z.infer<InteractionBranchSchema>;
}
