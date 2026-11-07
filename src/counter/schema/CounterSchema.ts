import type { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { CounterNumberSchema } from "./CounterNumberSchema";

/** One Item-local definition; each live instance owns its independent state. */
export const CounterSchema = CounterBoundsSchema.safeExtend({
	uid: IdSchema.regex(
		/^(?!__proto__$)/u,
		"Counter UID cannot be __proto__ because save parsing discards that key.",
	).describe("Immutable Counter UID, unique within its owning Item."),
	title: TitleSchema.describe(
		"The Counter Name in English, translated through the pack text pipeline. References use its immutable UID.",
	),
	initial: CounterNumberSchema.describe("Required explicit initial value for a fresh instance."),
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
		...CounterBoundsSchema.meta(),
		id: "CounterSchema",
		"x-serakki-canonical-validation": [
			"counter-bound-ordering",
			"counter-initial-containment",
		],
		description:
			"An Item-local named Counter with an explicit initial value and at least one fixed gameplay bound. Bounds never change on a live instance.",
	});
export type CounterSchema = typeof CounterSchema;
export namespace CounterSchema {
	export type Type = z.infer<CounterSchema>;
}
