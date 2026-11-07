import { z } from "zod";
import { DirectOutcomeSequenceSchema } from "./DirectOutcomeSequenceSchema";
import { OutcomeRollSchema } from "./OutcomeRollSchema";
import { OutcomeRollsSchema } from "./OutcomeRollsSchema";
import { WeightedOutcomeSchema } from "./WeightedOutcomeSchema";
import { WeightedOutcomesSchema } from "./WeightedOutcomesSchema";
import { DirectOutcomeSchema } from "./DirectOutcomeSchema";

const { outcome, available } = DirectOutcomeSequenceSchema.shape;
const directRoll = OutcomeRollSchema.extend({
	outcome: z.tuple(
		[
			DirectOutcomeSchema,
		],
		DirectOutcomeSchema,
	),
});
const roll = z.tuple(
	[
		directRoll,
	],
	directRoll,
);
const [sequenceSet, rollSet] = WeightedOutcomeSchema.options;
const directSet = z.discriminatedUnion("type", [
	sequenceSet.extend({
		outcome,
	}),
	rollSet.extend({
		roll,
	}),
]);

export const DirectOutcomePlanSchema = z
	.discriminatedUnion("type", [
		DirectOutcomeSequenceSchema,
		OutcomeRollsSchema.extend({
			available,
			roll,
		}),
		WeightedOutcomesSchema.extend({
			available,
			sets: z.tuple(
				[
					directSet,
				],
				directSet,
			),
		}),
	])
	.meta({
		id: "DirectOutcomePlanSchema",
		description: "An Outcome plan without a Line, optionally gated before selection or rolls.",
	});
export type DirectOutcomePlanSchema = typeof DirectOutcomePlanSchema;
export namespace DirectOutcomePlanSchema {
	export type Type = z.infer<DirectOutcomePlanSchema>;
}
