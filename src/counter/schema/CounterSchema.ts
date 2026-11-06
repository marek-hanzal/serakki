import { z } from "zod";
import { createModValueSchemaFn } from "~/influence/schema/ModValueSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { CounterNumberSchema } from "./CounterNumberSchema";

const counterBound = createModValueSchemaFn(CounterNumberSchema, CounterNumberSchema).meta({
	id: "CounterModValueSchema",
});

/** One Item-local definition; each live instance owns its independent state. */
export const CounterSchema = z
	.strictObject({
		min: counterBound.optional().describe("Optional minimum with its own conditional changes."),
		max: counterBound.optional().describe("Optional maximum with its own conditional changes."),
		uid: IdSchema.regex(
			/^(?!__proto__$)/u,
			"Counter UID cannot be __proto__ because save parsing discards that key.",
		).describe("Immutable Counter UID, unique within its owning Item."),
		title: TitleSchema.describe(
			"The Counter Name in English, translated through the pack text pipeline. References use its immutable UID.",
		),
		initial: CounterNumberSchema.describe(
			"Required explicit initial value for a fresh instance.",
		),
	})
	.refine(({ min, max }) => min !== undefined || max !== undefined, {
		message: "Enter a minimum or maximum.",
		path: [
			"min",
		],
	})
	.refine(({ min, max }) => min === undefined || max === undefined || min.base <= max.base, {
		message: "Maximum must be at least the minimum.",
		path: [
			"max",
			"base",
		],
	})
	.refine(
		(counter) =>
			(counter.min === undefined || counter.initial >= counter.min.base) &&
			(counter.max === undefined || counter.initial <= counter.max.base),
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
			"An Item-local named Counter with explicit initial value, at least one gameplay bound and optional conditional bound changes.",
	});
export type CounterSchema = typeof CounterSchema;
export namespace CounterSchema {
	export type Type = z.infer<CounterSchema>;
}
