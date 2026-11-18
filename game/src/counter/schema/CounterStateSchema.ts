import type { z } from "zod";
import { CounterNumberSchema } from "./CounterNumberSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";

/** The effective value and bounds belong to this exact live instance. */
export const CounterStateSchema = CounterBoundsSchema.safeExtend({
	value: CounterNumberSchema,
})
	.refine(
		(counter) =>
			(counter.min === undefined || counter.value >= counter.min) &&
			(counter.max === undefined || counter.value <= counter.max),
		{
			message: "Value must be within the Counter's bounds.",
			path: [
				"value",
			],
		},
	)
	.meta({
		id: "CounterStateSchema",
		"x-serakki-canonical-validation": [
			"counter-value-containment",
		],
		description:
			"One instance-owned Counter value and fixed bounds, preserved together through save/load and explicit transfer.",
	});
export type CounterStateSchema = typeof CounterStateSchema;
export namespace CounterStateSchema {
	export type Type = z.infer<CounterStateSchema>;
}
