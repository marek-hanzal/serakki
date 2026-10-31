import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const PackTranslationTargetSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal("game"),
				field: z.enum([
					"title",
					"introduction",
				]),
			})
			.strict(),
		z
			.object({
				type: z.literal("item"),
				itemUid: IdSchema,
				field: z.enum([
					"title",
					"description",
				]),
			})
			.strict(),
		z
			.object({
				type: z.literal("line"),
				lineUid: IdSchema,
				field: z.enum([
					"title",
					"description",
				]),
			})
			.strict(),
		z.strictObject({
			type: z.literal("counter"),
			ownerItemUid: IdSchema,
			counterUid: IdSchema,
			field: z.literal("title"),
		}),
		z.strictObject({
			type: z.literal("ruleset"),
			ownerItemUid: IdSchema,
			ruleSetUid: IdSchema,
			field: z.literal("hint"),
		}),
	])
	.meta({
		id: "PackTranslationTargetSchema",
		description:
			"An authored Game text slot. A local RuleSet hint is identified by its owner Item UID, RuleSet UID and exact English value, never its rule position.",
	});
export type PackTranslationTargetSchema = typeof PackTranslationTargetSchema;
export namespace PackTranslationTargetSchema {
	export type Type = z.infer<PackTranslationTargetSchema>;
}
