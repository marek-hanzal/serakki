import { z } from "zod";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const CounterOutcomeSchema = z
	.object({
		type: z.literal("counter"),
		available: IdSchema.optional(),
		counterUid: IdSchema,
		delta: CounterNumberSchema,
	})
	.strict()
	.meta({
		id: "CounterOutcomeSchema",
		description:
			"Apply a signed Counter change on exact Self, including the participant of an Apply/Receive branch. Counterparty changes require an explicit Item interaction selector; own Counters remain available with Group/Any. The change saturates against its definition's fixed bounds in authored order. It does not require sufficient stock or remove an Item at zero.",
	});
export type CounterOutcomeSchema = typeof CounterOutcomeSchema;
export namespace CounterOutcomeSchema {
	export type Type = z.infer<CounterOutcomeSchema>;
}
