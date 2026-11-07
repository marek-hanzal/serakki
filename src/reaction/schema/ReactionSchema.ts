import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

const ReservedReactionUid = "__proto__";

const header = {
	uid: IdSchema.refine(
		(uid) => uid !== ReservedReactionUid,
		`Reaction UID cannot be ${ReservedReactionUid} because save parsing discards that key.`,
	).meta({
		not: {
			const: ReservedReactionUid,
		},
	}),
	title: TitleSchema,
	conditionUid: IdSchema.describe(
		"This owner's Condition which arms a reaction while true. False rearms a completed reaction.",
	),
	available: IdSchema.optional().describe(
		"Optional owner-local Condition required to attempt this activation. Rejection leaves the Reaction waiting.",
	),
};

const [sequence, rolls, sets] = OutcomePlanSchema.options;
const ReactionSequenceSchema = sequence.extend(header).meta({
	id: "ReactionSequenceSchema",
});
const ReactionRollsSchema = rolls.extend(header).meta({
	id: "ReactionRollsSchema",
});
const ReactionSetsSchema = sets.extend(header).meta({
	id: "ReactionSetsSchema",
});

/** An activation waits for its direct Outcomes to settle successfully. */
export const ReactionSchema = z
	.discriminatedUnion(
		"type",
		[
			ReactionSequenceSchema,
			ReactionRollsSchema,
			ReactionSetsSchema,
		],
		{
			error: "Choose Outcomes for this Reaction.",
		},
	)
	.meta({
		id: "ReactionSchema",
		description:
			"An Item-local Condition with direct Outcomes. Unavailable or blocked actions wait for a later Tick. Success or no-op completes the activation.",
	});

export type ReactionSchema = typeof ReactionSchema;
export namespace ReactionSchema {
	export type Type = z.infer<ReactionSchema>;
}
