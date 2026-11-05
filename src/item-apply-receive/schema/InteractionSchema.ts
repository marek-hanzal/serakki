import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

const BranchLinesSchema = z
	.array(
		LineReferenceSchema.omit({
			lineUid: true,
		}).extend({
			line: LineSchema,
		}),
	)
	.refine(
		(candidates) => new Set(candidates.map(({ line }) => line.uid)).size === candidates.length,
		{
			message: "Each branch Line must have its own identity.",
		},
	);

const BranchesSchema = z.object({
	uid: IdSchema,
	available: IdSchema.optional().describe(
		"Optional author-local Condition required for the selected interaction, evaluated with its author as Self. Rejection never falls through to another rule or Swap.",
	),
	dragged: BranchLinesSchema.optional().describe(
		"Owned weighted Lines executed with the exact dragged identity as Self. Omission is a neutral success.",
	),
	receiver: BranchLinesSchema.optional().describe(
		"Owned weighted Lines executed with the exact receiving identity as Self. Conditions belong to this interaction's Item.",
	),
});
export const InteractionSchema = BranchesSchema.extend({
	on: z
		.enum([
			"apply",
			"receive",
		])
		.describe(
			"Apply selects the target from the dragged Item and runs dragged first; Receive selects the incoming Item from the target and runs target first. First matching Apply wins before Receive; selected rejection never falls through. Both branches commit together.",
		),
	selector: SelectorSchema.describe(
		"The opposite participant. Apply Any intentionally shadows every Receive rule on the target.",
	),
})
	.strict()
	.meta({
		id: "InteractionSchema",
		description:
			"One atomic immediate interaction with two exact Self subjects and embedded weighted Line pools. No implicit participant effects.",
	});
export type InteractionSchema = typeof InteractionSchema;
export namespace InteractionSchema {
	export type Type = z.infer<InteractionSchema>;
	export type Candidate = z.infer<typeof BranchLinesSchema>[number];
}
