import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { CounterBoundsSchema } from "./CounterBoundsSchema";
import { CounterNumberSchema } from "./CounterNumberSchema";

export const CounterRuleSchema = CounterBoundsSchema.safeExtend({
	type: z.literal("counter"),
	counterUid: IdSchema.describe(
		"Counter read on the exact Self Item; when it is absent the whole Condition is false, including under NOT.",
	),
	min: CounterNumberSchema.optional().describe(
		"Lower comparison value; omit it to compare only a maximum, but give at least one bound.",
	),
	max: CounterNumberSchema.optional().describe(
		"Upper comparison value; omit it to compare only a minimum. Equal included bounds require that exact value.",
	),
	minInclusive: z.boolean().default(true),
	maxInclusive: z.boolean().default(true),
}).meta({
	...CounterBoundsSchema.meta(),
	id: "CounterRuleSchema",
	description:
		"Compare a Counter on the exact Self Item against a numeric range. Group/Any interactions retain their exact participant. Bounds are inclusive by default. Any missing numeric Counter read makes the entire Condition false before AND/OR/NOT.",
});
