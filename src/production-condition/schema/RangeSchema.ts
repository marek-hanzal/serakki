import { z } from "zod";

import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

import { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";

/**
 * A condition that checks whether an item query returns a quantity within an
 * inclusive range.
 */
export const RangeSchema = z
	.object({
		query: ConditionQuerySchema.describe(
			"The physical Item query whose matching quantity is compared with these bounds.",
		),
		/**
		 * Identifies this condition as an inclusive item-query quantity range check.
		 */
		type: z
			.literal("range")
			.describe(
				"The canonical Item-count predicate. Minimum 1 without a maximum means Exists; equal minimum and maximum mean an exact count.",
			),
		/**
		 * Smallest item quantity accepted by this condition.
		 */
		min: NonNegativeIntegerSchema.optional().describe(
			"The smallest item quantity accepted; omitted means no lower bound.",
		),
		/**
		 * Largest item quantity accepted by this condition.
		 */
		max: NonNegativeIntegerSchema.optional().describe(
			"The largest item quantity accepted; omitted means no upper bound.",
		),
	})
	.strict()
	.refine((value) => value.min !== undefined || value.max !== undefined, {
		message: "Enter a minimum or maximum count.",
		path: [
			"min",
		],
	})
	.refine(
		(value) => value.min === undefined || value.max === undefined || value.max >= value.min,
		{
			message: "Maximum count must be at least the minimum count.",
			path: [
				"max",
			],
		},
	)
	.meta({
		id: "when.RangeSchema",
		description:
			"An inclusive item-query count range with at least one bound. Omitted bounds are unbounded. Canonical validation requires max >= min when both are present.",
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
			"count-range-bound-ordering",
		],
	});

export type RangeSchema = typeof RangeSchema;

export namespace RangeSchema {
	export type Type = z.infer<RangeSchema>;
}
