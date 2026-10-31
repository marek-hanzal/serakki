import { z } from "zod";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { CounterNumberSchema } from "./CounterNumberSchema";

/** Applied bounds are a settled decision: restoring them must not advance feedback. */
export const CounterStateSchema = CounterBoundsSchema.safeExtend({
	value: CounterNumberSchema,
})
	.refine(
		(state) =>
			(state.min === undefined || state.value >= state.min) &&
			(state.max === undefined || state.value <= state.max),
		{
			message: "Counter value must be within its applied bounds.",
			path: [
				"value",
			],
		},
	)
	.meta({
		...CounterBoundsSchema.meta(),
		id: "CounterStateSchema",
		"x-serakki-canonical-validation": [
			"counter-bound-ordering",
			"counter-value-containment",
		],
		description:
			"The canonical current value and the effective bounds applied at its last settlement. Persist all three without re-evaluating Influences on load.",
	});
export type CounterStateSchema = typeof CounterStateSchema;
export namespace CounterStateSchema {
	export type Type = z.infer<CounterStateSchema>;
}
