import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { RuntimeAdjustmentRuleSchema } from "~/production-line/schema/RuntimeAdjustmentRuleSchema";
import { RuntimeMultiplierRuleSchema } from "~/production-line/schema/RuntimeMultiplierRuleSchema";

/** An authored duration modifier gated by one named Condition; consumers bind its use. */
export const InfluenceSchema = z
	.object({
		uid: IdSchema,
		title: TitleSchema,
		conditionUid: IdSchema,
		modifier: z.discriminatedUnion(
			"type",
			[
				z
					.object({
						type: z.literal("duration-multiplier"),
						multiplier: RuntimeMultiplierRuleSchema.shape.multiplier.describe(
							"The positive factor multiplied into a bound duration.",
						),
					})
					.strict(),
				z
					.object({
						type: z.literal("duration-adjustment"),
						adjustMs: RuntimeAdjustmentRuleSchema.shape.adjustMs.describe(
							"The signed millisecond adjustment added to a bound duration.",
						),
					})
					.strict(),
			],
			{
				error: "Add a duration change before saving this Influence.",
			},
		),
	})
	.strict()
	.meta({
		id: "InfluenceSchema",
		description:
			"A reusable named Influence with one Condition and one typed duration modifier. Authoring this definition does not bind it to gameplay.",
	});

export type InfluenceSchema = typeof InfluenceSchema;

export namespace InfluenceSchema {
	export type Type = z.infer<InfluenceSchema>;
}
