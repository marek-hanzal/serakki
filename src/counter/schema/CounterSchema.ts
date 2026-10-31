import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { CounterNumberSchema } from "./CounterNumberSchema";

/** One Item-local definition; each live instance owns its independent state. */
export const CounterSchema = CounterBoundsSchema.safeExtend({
	uid: IdSchema.describe("Immutable Counter UID, unique within its owning Item."),
	name: z
		.string()
		.regex(
			/^[a-z][a-z0-9_-]{0,63}$/,
			"Use a name beginning with a lowercase letter, followed by lowercase letters, digits, _ or -.",
		)
		.describe(
			"Unique name within this Item. References use the UID; replacement transfers values between matching names.",
		),
	title: TitleSchema.describe(
		"English player-facing name, translated through the pack text pipeline.",
	),
	initial: CounterNumberSchema.describe("Required explicit initial value for a fresh instance."),
	influences: z
		.array(IdSchema)
		.refine(
			(values) => new Set(values).size === values.length,
			"Each Influence may be selected once.",
		)
		.optional()
		.describe(
			"Ordered Item-local Influences changing this Counter's existing minimum or maximum.",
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
