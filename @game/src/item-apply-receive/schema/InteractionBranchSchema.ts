import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";
import { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";

// Narrow every leaf before composing the shared plan forms, including weighted rolls.
const InteractionOutcomeSchema = z
	.union(
		OutcomeSchema.options.filter(
			(option): option is Exclude<typeof option, typeof MoveOutcomeSchema> =>
				option !== MoveOutcomeSchema,
		),
	)
	.meta({
		id: "InteractionOutcomeSchema",
	});
const interactionOutcomes = z.tuple(
	[
		InteractionOutcomeSchema,
	],
	InteractionOutcomeSchema,
);
const InteractionRollSchema = OutcomeRollSchema.extend({
	outcome: interactionOutcomes,
}).meta({
	id: "InteractionRollSchema",
});
const interactionRolls = z.tuple(
	[
		InteractionRollSchema,
	],
	InteractionRollSchema,
);

const header = {
	available: IdSchema.optional().describe(
		"Optional author-local Condition required with this participant as Self. Rejection blocks the complete interaction.",
	),
};
const [sequence, rolls, sets] = OutcomePlanSchema.options;
const InteractionSequenceSchema = sequence
	.extend({
		...header,
		outcome: z.array(InteractionOutcomeSchema),
	})
	.meta({
		id: "InteractionSequenceSchema",
	});
const InteractionRollsSchema = rolls
	.extend({
		...header,
		roll: interactionRolls,
	})
	.meta({
		id: "InteractionRollsSchema",
	});
const [weightedSequence, weightedRolls] = WeightedOutcomeSchema.options;
const InteractionWeightedOutcomeSchema = z
	.discriminatedUnion("type", [
		weightedSequence.extend({
			outcome: z.array(InteractionOutcomeSchema),
		}),
		weightedRolls.extend({
			roll: interactionRolls,
		}),
	])
	.meta({
		id: "InteractionWeightedOutcomeSchema",
	});
const InteractionSetsSchema = sets
	.extend({
		...header,
		sets: z.tuple(
			[
				InteractionWeightedOutcomeSchema,
			],
			InteractionWeightedOutcomeSchema,
		),
	})
	.meta({
		id: "InteractionSetsSchema",
	});

/** Participant plans retain every Outcome except Move, so contact cannot start another Move. */
export const InteractionBranchSchema = z
	.discriminatedUnion("type", [
		InteractionSequenceSchema,
		InteractionRollsSchema,
		InteractionSetsSchema,
	])
	.meta({
		id: "InteractionBranchSchema",
		description:
			"One participant's Outcome plan, excluding Move, and optional availability gate in an atomic interaction.",
	});
export type InteractionBranchSchema = typeof InteractionBranchSchema;
export namespace InteractionBranchSchema {
	export type Type = z.infer<InteractionBranchSchema>;
}
