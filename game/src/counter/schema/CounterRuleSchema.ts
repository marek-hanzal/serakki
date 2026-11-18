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
		"Compare a Counter on the exact Self Item against a numeric range. Group/Any interactions retain their exact participant. Bounds are inclusive by default. Any missing numeric Counter read makes the entire Condition false before AND/OR/NOT.",
});
export type CounterRuleSchema = typeof CounterRuleSchema;
export namespace CounterRuleSchema {
	export type Type = z.infer<CounterRuleSchema>;
}
