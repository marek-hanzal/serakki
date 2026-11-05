import { z } from "zod";
import { CounterInfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { CounterNumberSchema } from "./CounterNumberSchema";

/** One Item-local definition; each live instance owns its independent state. */
export const CounterSchema = CounterBoundsSchema.safeExtend({
	uid: IdSchema.describe("Immutable Counter UID, unique within its owning Item."),
	title: TitleSchema.describe(
		"The Counter Name in English, translated through the pack text pipeline. References use its immutable UID.",
	),
	initial: CounterNumberSchema.describe("Required explicit initial value for a fresh instance."),
	influences: z
		.array(CounterInfluenceSchema)
		.refine(
			(values) => new Set(values.map(({ uid }) => uid)).size === values.length,
			"Influence UIDs must be unique within this Counter.",
		)
		.optional()
		.describe("Ordered inline Influences changing this Counter's existing minimum or maximum."),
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
