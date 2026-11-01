import { z } from "zod";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { CounterTargetSchema } from "~/counter/schema/CounterTargetSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

export const CounterOutcomeSchema = z
	.object({
		type: z.literal("counter"),
		target: CounterTargetSchema,
		counterUid: IdSchema,
		operation: z.enum([
			"add",
			"subtract",
		]),
		amount: CounterNumberSchema.nonnegative(),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "CounterOutcomeSchema",
		description:
			"Add or subtract a Counter amount on exact self or every physical query target; an empty query is a no-op. Each operation saturates against the currently applied bounds, in authored order. It does not require sufficient stock or remove an Item at zero.",
	});
export type CounterOutcomeSchema = typeof CounterOutcomeSchema;
export namespace CounterOutcomeSchema {
	export type Type = z.infer<CounterOutcomeSchema>;
}
