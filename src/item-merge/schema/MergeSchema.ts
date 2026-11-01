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
		"Lines executed with the exact receiving identity as Self. Definitions remain owned by this Merge's Item.",
	),
});
export const MergeSchema = z
	.discriminatedUnion("on", [
		BranchesSchema.extend({
			on: z.literal("dragged"),
			target: SelectorSchema,
		}).strict(),
		BranchesSchema.extend({
			on: z
				.literal("received")
				.describe(
					"Receiver-owned fallback when no source selector matches. Receives any incoming Item; never swaps after rejection.",
				),
		}).strict(),
	])
	.meta({
		id: "MergeSchema",
		description:
			"One atomic immediate interaction with two exact Self subjects and weighted local Line pools. No implicit participant effects.",
	});
export type MergeSchema = typeof MergeSchema;
export namespace MergeSchema {
	export type Type = z.infer<MergeSchema>;
}
