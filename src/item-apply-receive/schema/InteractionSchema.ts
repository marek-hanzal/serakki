import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { LineReferencesSchema } from "~/production-line/schema/LineReferencesSchema";

const BranchesSchema = z.object({
	uid: IdSchema,
	first: z
		.enum([
			"dragged",
			"target",
		])
		.describe(
			"Selection, shared input allocation and Outcome application order. Both branches commit together.",
		),
	dragged: LineReferencesSchema.optional().describe(
		"Lines executed with the exact dragged identity as Self. Omission is a neutral success.",
	),
	receiver: LineReferencesSchema.optional().describe(
		"Lines executed with the exact receiving identity as Self. Definitions remain owned by this interaction's Item.",
	),
});
export const InteractionSchema = BranchesSchema.extend({
	on: z
		.enum([
			"apply",
			"receive",
		])
		.describe(
			"Apply selects the target from the dragged Item; Receive selects the incoming Item from the target. First matching Apply wins before Receive; selected rejection never falls through.",
		),
	selector: SelectorSchema.describe(
		"The opposite participant. Apply Any intentionally shadows every Receive rule on the target.",
	),
})
	.strict()
	.meta({
		id: "InteractionSchema",
		description:
			"One atomic immediate interaction with two exact Self subjects and weighted local Line pools. No implicit participant effects.",
	});
export type InteractionSchema = typeof InteractionSchema;
export namespace InteractionSchema {
	export type Type = z.infer<InteractionSchema>;
}
