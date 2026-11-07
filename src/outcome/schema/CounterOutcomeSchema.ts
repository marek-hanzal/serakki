import { z } from "zod";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const CounterOutcomeSchema = z
	.object({
		type: z.literal("counter"),
		available: IdSchema.optional(),
		target: ExactItemTargetSchema,
		counterUid: IdSchema,
		delta: CounterNumberSchema,
	})
	.strict()
	.meta({
		id: "CounterOutcomeSchema",
		description:
			"Apply a signed Counter change on exact Self or every physical query target. An empty query is a no-op. Each change saturates against its Item definition's fixed bounds in authored order. It does not require sufficient stock or remove an Item at zero.",
	});
export type CounterOutcomeSchema = typeof CounterOutcomeSchema;
export namespace CounterOutcomeSchema {
	export type Type = z.infer<CounterOutcomeSchema>;
}
