import type { z } from "zod";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { CounterNumberSchema } from "./CounterNumberSchema";
import { CounterSchema } from "./CounterSchema";

/** Creation defaults, never a restriction on an instance's inherited Counter set. */
export const InitialCounterSchema = CounterBoundsSchema.safeExtend({
	uid: CounterSchema.shape.uid.describe(
		"Catalogue Counter that every new instance of this Item starts with.",
	),
	initial: CounterNumberSchema.describe(
		"Whole value of a newly created instance, within its bounds; saved instances keep their current values.",
	),
})
	.refine(
		(counter) =>
			(counter.min === undefined || counter.initial >= counter.min) &&
			(counter.max === undefined || counter.initial <= counter.max),
		{
			message: "Initial value must be within the Counter's bounds.",
			path: [
				"initial",
			],
		},
	)
	.meta({
		id: "InitialCounterSchema",
		"x-serakki-canonical-validation": [
			"counter-bound-ordering",
			"counter-initial-containment",
		],
	});
export type InitialCounterSchema = typeof InitialCounterSchema;
export namespace InitialCounterSchema {
	export type Type = z.infer<InitialCounterSchema>;
}
