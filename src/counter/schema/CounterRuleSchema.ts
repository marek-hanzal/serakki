import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";

export const CounterRuleSchema = CounterBoundsSchema.safeExtend({
	type: z.literal("counter"),
	counterUid: IdSchema,
	minInclusive: z.boolean().default(true),
	maxInclusive: z.boolean().default(true),
}).meta({
	...CounterBoundsSchema.meta(),
	id: "CounterRuleSchema",
	description:
		"Compare a Counter on the exact Self Item against a numeric range. Counterparty Condition uses require an explicit Item interaction selector; own Counters remain available with Group/Any. Bounds are inclusive by default. Missing Counter state is an error.",
});
export type CounterRuleSchema = typeof CounterRuleSchema;
export namespace CounterRuleSchema {
	export type Type = z.infer<CounterRuleSchema>;
}
