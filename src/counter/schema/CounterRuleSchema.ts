import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";

export const CounterRuleSchema = CounterBoundsSchema.safeExtend({
	type: z.literal("counter"),
	target: ExactItemTargetSchema,
	counterUid: IdSchema,
	minInclusive: z.boolean().default(true),
	maxInclusive: z.boolean().default(true),
}).meta({
	...CounterBoundsSchema.meta(),
	id: "CounterRuleSchema",
	description:
		"Compare a selected Counter against a numeric range. Any matching physical instance may satisfy the range; no candidates means false. Bounds are inclusive unless explicitly made exclusive. Missing Counter state is an error, never an invented zero.",
});
export type CounterRuleSchema = typeof CounterRuleSchema;
export namespace CounterRuleSchema {
	export type Type = z.infer<CounterRuleSchema>;
}
