import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";

const fields = {
	uid: IdSchema.describe(
		"Immutable Influence UID, unique within its owning Production or Counter.",
	),
	title: TitleSchema,
	conditionUid: IdSchema,
};
const counterMultiplier = z.strictObject({
	type: z.literal("counter-multiplier"),
	bound: z.enum([
		"min",
		"max",
	]),
	multiplier: z.number().positive(),
});
const counterAdjustment = z.strictObject({
	type: z.literal("counter-adjustment"),
	bound: z.enum([
		"min",
		"max",
	]),
	adjust: CounterNumberSchema,
});
const durationMultiplier = z.strictObject({
	type: z.literal("duration-multiplier"),
	multiplier: z
		.number()
		.positive()
		.describe("The positive factor multiplied into a bound duration."),
});
const durationAdjustment = z.strictObject({
	type: z.literal("duration-adjustment"),
	adjustMs: z
		.number()
		.int()
		.describe("The signed millisecond adjustment added to a bound duration."),
});

const changeError = "Add a supported change before saving this Influence.";

/** Shared shape for Condition-gated changes read across both owners. */
export const InfluenceSchema = z
	.strictObject({
		...fields,
		modifier: z.discriminatedUnion(
			"type",
			[
				counterMultiplier,
				counterAdjustment,
				durationMultiplier,
				durationAdjustment,
			],
			{
				error: changeError,
			},
		),
	})
	.meta({
		id: "InfluenceSchema",
	});

export type InfluenceSchema = typeof InfluenceSchema;

export const CounterInfluenceSchema = InfluenceSchema.extend({
	modifier: z.discriminatedUnion(
		"type",
		[
			counterMultiplier,
			counterAdjustment,
		],
		{
			error: changeError,
		},
	),
}).meta({
	id: "CounterInfluenceSchema",
	description: "A Condition-gated change to an existing bound on the owning Counter.",
});

export const ProductionInfluenceSchema = InfluenceSchema.extend({
	modifier: z.discriminatedUnion(
		"type",
		[
			durationMultiplier,
			durationAdjustment,
		],
		{
			error: changeError,
		},
	),
}).meta({
	id: "ProductionInfluenceSchema",
	description: "A Condition-gated duration change on the owning Production.",
});

export namespace InfluenceSchema {
	export type Type = z.infer<InfluenceSchema>;
	export type Counter = z.infer<typeof CounterInfluenceSchema>;
	export type Production = z.infer<typeof ProductionInfluenceSchema>;
}
