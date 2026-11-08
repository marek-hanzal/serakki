import { z } from "zod";

import { NonEmptyStringSchema } from "~/game-value/schema/NonEmptyStringSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { HasCounterRuleSchema } from "~/counter/schema/HasCounterRuleSchema";
import { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";

const fields = {
	not: z.boolean().default(false).describe("Whether to negate this primitive's result."),
	hint: NonEmptyStringSchema.optional().describe(
		"Explains why this Rule blocks availability when its enclosing Condition fails.",
	),
};

/** Anonymous boolean facts; the enclosing Condition owns their reuse. */
export const RuleSchema = z
	.discriminatedUnion("type", [
		HasCounterRuleSchema.extend(fields),
		z
			.object({
				type: z.literal("in-space"),
				spaceUid: IdSchema.describe(
					"Selected named Space definition, never a runtime instance ID.",
				),
				...fields,
			})
			.strict()
			.meta({
				id: "rule.InSpaceSchema",
				description:
					"Matches the active Space definition of the caller's physical origin instance, including global and Item-bound instances. Uses contextRuntime when supplied for pre-effect geometry and active definition; otherwise the pinned Runtime. Requires an admitted origin and initialized instance, not a Self Item or population query. Independent of the viewed Space. Authored in Item-owned Conditions.",
			}),
		PatternRuleSchema.safeExtend(fields).meta({
			...PatternRuleSchema.meta(),
			id: "rule.PatternSchema",
		}),
		CounterRuleSchema.safeExtend(fields).meta({
			...CounterRuleSchema.meta(),
			id: "rule.CounterSchema",
		}),
		RangeSchema.safeExtend(fields).meta({
			...RangeSchema.meta(),
			id: "rule.RangeSchema",
		}),
		z
			.object({
				type: z.literal("illumination"),
				min: z.number().nonnegative().optional().describe("Inclusive minimum illuminance."),
				max: z.number().nonnegative().optional().describe("Inclusive maximum illuminance."),
				...fields,
			})
			.strict()
			.refine((rule) => rule.min !== undefined || rule.max !== undefined, {
				message: "Enter a minimum or maximum illumination.",
				path: [
					"min",
				],
			})
			.refine(
				(rule) => rule.min === undefined || rule.max === undefined || rule.max >= rule.min,
				{
					message: "Maximum illumination must be at least the minimum illumination.",
					path: [
						"max",
					],
				},
			)
			.meta({
				id: "rule.IlluminationSchema",
				description:
					"An inclusive illuminance range at the origin cell, using the Engine's total ambient and local light. Values are nonnegative relative luminance, may exceed 1, and have no implicit upper limit. At least one bound is required; omitted bounds are unbounded.",
				anyOf: [
					{
						required: [
							"min",
						],
					},
					{
						required: [
							"max",
						],
					},
				],
				"x-serakki-canonical-validation": [
					"illumination-range-bound-ordering",
				],
			}),
		z
			.object({
				type: z.literal("atmosphere-phase"),
				space: z
					.discriminatedUnion("type", [
						z
							.object({
								type: z.literal("origin"),
							})
							.strict(),
						z
							.object({
								type: z.literal("space"),
								spaceUid: IdSchema,
							})
							.strict(),
					])
					.describe("The caller's exact origin instance or a named global Space."),
				atmosphereUid: IdSchema,
				phaseUid: IdSchema.optional().describe(
					"Optional exact phase UID in the selected Atmosphere. Omit to match the Atmosphere only, without sampling its daily timeline.",
				),
				...fields,
			})
			.strict()
			.meta({
				id: "rule.AtmospherePhaseSchema",
				description:
					"Matches the effective Atmosphere in the selected live Space, optionally requiring an exact daily phase. The stored target is active immediately through daily blends and Atmosphere handoffs. An omitted phase needs no timeline. False for an uninitialized global Space.",
			}),
		z
			.object({
				type: z.literal("time"),
				min: GameTimeSchema.describe("Inclusive start of the world's time-of-day range."),
				max: GameTimeSchema.describe("Inclusive end of the world's time-of-day range."),
				...fields,
			})
			.strict()
			.meta({
				id: "rule.TimeSchema",
				description:
					"An inclusive range of the world's canonical time of day, in game minutes. A start later than the end crosses midnight; equal bounds select only that exact time.",
			}),
	])
	.meta({
		id: "RuleSchema",
		description:
			"One anonymous boolean primitive with optional negation and one optional blocking hint for a failed enclosing Condition after negation and group evaluation.",
	});

export type RuleSchema = typeof RuleSchema;

export namespace RuleSchema {
	export type Type = z.infer<RuleSchema>;
}
