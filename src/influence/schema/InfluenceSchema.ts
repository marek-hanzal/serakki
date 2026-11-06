import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

export const InfluenceSchema = z
	.strictObject({
		uid: IdSchema.describe("Immutable Influence UID, unique within its owning value."),
		title: TitleSchema,
		conditionUid: IdSchema,
		modifier: z.discriminatedUnion(
			"type",
			[
				z.strictObject({
					type: z.literal("multiplier"),
					multiplier: z.number().positive(),
				}),
				z.strictObject({
					type: z.literal("adjustment"),
					adjust: z.number().describe("Signed adjustment in the owning value's units."),
				}),
			],
			{
				error: "Add a supported change before saving this Influence.",
			},
		),
	})
	.meta({
		id: "InfluenceSchema",
	});

export type InfluenceSchema = typeof InfluenceSchema;
export namespace InfluenceSchema {
	export type Type = z.infer<InfluenceSchema>;
}
