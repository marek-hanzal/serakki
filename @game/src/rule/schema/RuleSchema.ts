import { z } from "zod";

import { NonEmptyStringSchema } from "~/game-value/schema/NonEmptyStringSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { HasCounterRuleSchema } from "~/counter/schema/HasCounterRuleSchema";
import { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";

const fields = {
	not: z
		.boolean()
		.default(false)
		.describe("Whether this Rule requires the opposite of its fact (NOT)."),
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
					"Named Space definition matched where the action runs, independent of the viewed room, including rooms bound to Items; never a runtime instance ID.",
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
					.describe(
						"The physical origin where this action runs, including Inventories, or a named Space's global instance.",
					),
				atmosphereUid: IdSchema,
				phaseUid: IdSchema.optional().describe(
					"Optional exact phase in the selected Atmosphere, lasting from its start until the next phase starts, daily blends included; omit it to match the Atmosphere only without sampling its timeline.",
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
				max: GameTimeSchema.describe(
					"Exclusive end of the world's time-of-day range; an end before the start continues through midnight.",
				),
				...fields,
			})
			.strict()
			.meta({
				id: "rule.TimeSchema",
				description:
					"A daily range in game milliseconds. It includes the start and excludes the end. A start later than the end crosses midnight. Equal bounds form an empty range.",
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
