import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";

const BranchSchema = z.union([
	WeightedLinesSchema,
	DirectOutcomeSequenceSchema,
]);

const BranchesSchema = z.object({
	uid: IdSchema,
	available: IdSchema.optional().describe(
		"Optional Condition from the Item that defines this interaction. This check uses that Item’s instance as Self. Rejection never falls through to another rule or Swap.",
	),
	dragged: BranchSchema.optional().describe(
		"Weighted Lines or ordered Outcomes with the exact dragged identity as Self. Omission is a neutral success.",
	),
	receiver: BranchSchema.optional().describe(
		"Weighted Lines or ordered Outcomes with the target Item instance as Self. Conditions resolve from the Item that defines the interaction.",
	),
});
export const InteractionSchema = BranchesSchema.extend({
	on: z
		.enum([
			"apply",
			"receive",
		])
		.describe(
			"The dragged Item defines Apply and runs its branch first. The target Item defines Receive and runs the receiver branch first. A matching Apply takes precedence over Receive. Rejection of the selected interaction never falls through. Both branches commit together.",
		),
	selector: SelectorSchema.describe(
		"Selects the target for Apply or the incoming dragged Item for Receive. Apply Any intentionally shadows every Receive rule on the target.",
	),
})
	.strict()
	.meta({
		id: "InteractionSchema",
		description:
			"One atomic immediate interaction with two exact Self subjects. Each branch owns its weighted Lines or ordered Outcomes.",
	});
export type InteractionSchema = typeof InteractionSchema;
export namespace InteractionSchema {
	export type Type = z.infer<InteractionSchema>;
	export type Branch = z.infer<typeof BranchSchema>;
	export type Participant = "dragged" | "receiver";
}
