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
			"Apply a signed Counter change on exact Self, including the participant of an Apply/Receive branch. Group/Any interactions retain their exact participant. Missing Counter is a successful no-op; existing values saturate against their instance-owned bounds in authored order. It does not require sufficient stock or remove an Item at zero.",
	});
export type CounterOutcomeSchema = typeof CounterOutcomeSchema;
export namespace CounterOutcomeSchema {
	export type Type = z.infer<CounterOutcomeSchema>;
}
