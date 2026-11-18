import { z } from "zod";
import { CounterNumberSchema } from "./CounterNumberSchema";

export const CounterBoundsSchema = z
	.object({
		min: CounterNumberSchema.optional().describe(
			"Optional minimum; omission permits negative values down to the technical guard.",
		),
		max: CounterNumberSchema.optional().describe(
			"Optional maximum; omission permits values up to the technical guard.",
		),
	})
	.strict()
	.refine((bounds) => bounds.min !== undefined || bounds.max !== undefined, {
		message: "Enter a minimum or maximum.",
		path: [
			"min",
		],
	})
	.refine(
		(bounds) =>
			bounds.min === undefined || bounds.max === undefined || bounds.min <= bounds.max,
		{
			message: "Maximum must be at least the minimum.",
			path: [
				"max",
			],
		},
	)
	.meta({
		id: "CounterBoundsSchema",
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
			"counter-bound-ordering",
		],
	});
export type CounterBoundsSchema = typeof CounterBoundsSchema;
export namespace CounterBoundsSchema {
	export type Type = z.infer<CounterBoundsSchema>;
}
