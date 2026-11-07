import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";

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
};

const [sequence, rolls, sets] = DirectOutcomePlanSchema.options;

/** An activation waits for its direct Outcomes to settle successfully. */
export const ReactionSchema = z
	.discriminatedUnion(
		"type",
		[
			sequence.extend(header),
			rolls.extend(header),
			sets.extend(header),
		],
		{
			error: "Choose Outcomes for this Reaction.",
		},
	)
	.meta({
		id: "ReactionSchema",
		description:
			"An Item- or Space-local Condition with direct Outcomes. Unavailable or blocked actions wait for a later Tick. Success or no-op completes the activation.",
	});

export type ReactionSchema = typeof ReactionSchema;
export namespace ReactionSchema {
	export type Type = z.infer<ReactionSchema>;
}
