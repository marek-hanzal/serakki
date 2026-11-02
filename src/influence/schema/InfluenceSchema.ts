import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";

/** A named Condition-gated change; each consumer owns compatible types and application. */
export const InfluenceSchema = z
	.object({
		uid: IdSchema.describe(
			"Immutable Influence UID, unique within its owning Production or Counter.",
		),
		title: TitleSchema,
		conditionUid: IdSchema,
		modifier: z.discriminatedUnion(
			"type",
			[
				z
					.object({
						type: z.literal("counter-multiplier"),
						bound: z.enum([
							"min",
							"max",
						]),
						multiplier: z.number().positive(),
					})
					.strict(),
				z
					.object({
						type: z.literal("counter-adjustment"),
						bound: z.enum([
							"min",
							"max",
						]),
						adjust: CounterNumberSchema,
					})
					.strict(),
				z
					.object({
						type: z.literal("duration-multiplier"),
						multiplier: z
							.number()
							.positive()
							.describe("The positive factor multiplied into a bound duration."),
					})
					.strict(),
				z
					.object({
						type: z.literal("duration-adjustment"),
						adjustMs: z
							.number()
							.int()
							.describe(
								"The signed millisecond adjustment added to a bound duration.",
							),
					})
					.strict(),
			],
			{
				error: "Add a change before saving this Influence.",
			},
		),
	})
	.strict()
	.meta({
		id: "InfluenceSchema",
		description:
			"A conditional change embedded in one Production or Counter. Its Condition belongs to the containing Item; its consumer accepts compatible change types and supplies the required context.",
	});

export type InfluenceSchema = typeof InfluenceSchema;

export namespace InfluenceSchema {
	export type Type = z.infer<InfluenceSchema>;
}
