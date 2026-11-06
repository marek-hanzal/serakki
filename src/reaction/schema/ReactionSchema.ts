import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";

const ReservedReactionUid = "__proto__";

/** A true Condition waits for one eligible weighted Line to settle successfully. */
export const ReactionSchema = z
	.object({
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
		lines: WeightedLinesSchema.min(1, "Choose at least one Line.").describe(
			"Owned weighted Lines. Available requirements and inputs filter the pool; a blocked attempt waits for a later Tick.",
		),
	})
	.strict()
	.meta({
		id: "ReactionSchema",
		description:
			"An Item- or Space-local Condition and weighted Line pool, completed on success or no-op.",
	});

export type ReactionSchema = typeof ReactionSchema;
export namespace ReactionSchema {
	export type Type = z.infer<ReactionSchema>;
}
