import { z } from "zod";

import { NonEmptyStringSchema } from "~/game-value/schema/NonEmptyStringSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { GameTimePeriodEnumSchema } from "~/game-time/schema/GameTimePeriodEnumSchema";
import { GameTimePhaseEnumSchema } from "~/game-time/schema/GameTimePhaseEnumSchema";
import { CountSchema } from "~/production-condition/schema/CountSchema";
import { ExistsSchema } from "~/production-condition/schema/ExistsSchema";
import { InStackSchema } from "~/production-condition/schema/InStackSchema";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

const fields = {
	not: z.boolean().default(false).describe("Whether to negate this primitive's result."),
	hintTrue: NonEmptyStringSchema.optional().describe(
		"Optional player hint for a true primitive result before negation; negation preserves the explanation.",
	),
	hintFalse: NonEmptyStringSchema.optional().describe(
		"Optional player hint for a false primitive result before negation; negation preserves the explanation.",
	),
};

/** Anonymous boolean facts; reusable identity belongs to the enclosing RuleSet. */
export const RuleSchema = z
	.discriminatedUnion("type", [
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
					"Matches the active Space definition of the caller's physical origin instance, including global and Item-bound instances. Uses contextRuntime when supplied for pre-effect geometry and active definition; otherwise the pinned Runtime. Requires an admitted origin and initialized instance, not a Self Item or population query. Independent of the viewed Space. Available in Item-owned logic; excluded from Space-owned logic whose executing definition is already known.",
			}),
		PatternRuleSchema.safeExtend(fields).meta({
			...PatternRuleSchema.meta(),
			id: "rule.PatternSchema",
		}),
		CounterRuleSchema.safeExtend(fields).meta({
			...CounterRuleSchema.meta(),
			id: "rule.CounterSchema",
		}),
		ExistsSchema.safeExtend(fields).meta({
			...ExistsSchema.meta(),
			id: "rule.ExistsSchema",
		}),
		CountSchema.safeExtend(fields).meta({
			...CountSchema.meta(),
			id: "rule.CountSchema",
		}),
		RangeSchema.safeExtend(fields).meta({
			...RangeSchema.meta(),
			id: "rule.RangeSchema",
		}),
		InStackSchema.safeExtend(fields).meta({
			...InStackSchema.meta(),
			id: "rule.InStackSchema",
			description:
				"Checks whether the exact supplied subject is sleeping, held by a sleeping form, or inside an Inventory whose ownership ancestry includes a sleeping form. An active top is not in-stack merely because it has predecessors.",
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
				type: z.literal("light-color"),
				color: AtmosphereColorSchema.describe(
					"Encoded six-digit RGB target; decoded with the Engine's power-2.2 response.",
				),
				tolerance: z
					.number()
					.min(0)
					.max(Math.sqrt(3))
					.describe(
						"Inclusive Euclidean radius in peak-normalized linear RGB, 0 through sqrt(3). Removes intensity; zero light remains black. No implicit illumination gate.",
					),
				...fields,
			})
			.strict()
			.meta({
				id: "rule.LightColorSchema",
				description:
					"Color of total ambient plus local light at the physical origin. Normalize total and decoded target by their largest channel (zero stays zero), then require Euclidean distance <= tolerance. HDR proportions survive without clipping. Nonzero gray matches white; combine illumination separately if needed.",
			}),
		z
			.object({
				type: z.literal("time-fact"),
				atmosphereUid: IdSchema.describe(
					"Required Atmosphere whose authored cycle supplies the timing, independently of the current Space.",
				),
				fact: z.union([
					GameTimePeriodEnumSchema,
					GameTimePhaseEnumSchema,
				]),
				...fields,
			})
			.strict()
			.meta({
				id: "rule.TimeFactSchema",
				description:
					"One period or special phase from the selected Atmosphere's authored cycle at the pinned Runtime time. Uses the shared cycle projection with best-effort start-inclusive/end-exclusive boundaries. Day starts at Dawn and Night at Dusk; phase durations come from that cycle. Off and Fixed supply no facts, so the primitive is false. Independent of Space assignments, transitions, travelling visual fronts and the inclusive time range Rule.",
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
		z
			.object({
				type: z.literal("constant"),
				value: z.boolean(),
				...fields,
			})
			.strict(),
	])
	.meta({
		id: "RuleSchema",
		description:
			"One anonymous boolean primitive with optional negation and hints for the observed fact before negation.",
	});

export type RuleSchema = typeof RuleSchema;

export namespace RuleSchema {
	export type Type = z.infer<RuleSchema>;
}
