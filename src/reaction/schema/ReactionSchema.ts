import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";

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

/** An activation waits for its action to settle successfully. */
export const ReactionSchema = z
	.union([
		DirectOutcomeSequenceSchema.extend(header),
		z.strictObject({
			...header,
			type: z.never().optional(),
			lines: WeightedLinesSchema.min(1, "Choose at least one Line.").describe(
				"Owned weighted Lines. Available requirements and inputs filter the pool.",
			),
		}),
	])
	.meta({
		id: "ReactionSchema",
		description:
			"An Item- or Space-local Condition with direct Outcomes or weighted Lines. Unavailable or blocked actions wait for a later Tick. Success or no-op completes the activation.",
	});

export type ReactionSchema = typeof ReactionSchema;
export namespace ReactionSchema {
	export type Type = z.infer<ReactionSchema>;
}
