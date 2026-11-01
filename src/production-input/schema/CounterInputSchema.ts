import { z } from "zod";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { CounterTargetSchema } from "~/counter/schema/CounterTargetSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** One exact payment from one instance, committed when Production starts. */
export const CounterInputSchema = z
	.object({
		type: z.literal("counter"),
		target: CounterTargetSchema,
		counterUid: IdSchema,
		cost: CounterNumberSchema.positive().describe(
			"Positive amount subtracted from one eligible payer at Job start, without crossing its applied minimum. Enqueue only checks availability; cancellation does not refund payment.",
		),
	})
	.strict()
	.meta({
		id: "input.CounterSchema",
		description:
			"A Counter cost paid by this Item or one matching physical Item when Production starts. Query candidates never pool their values.",
	});

export type CounterInputSchema = typeof CounterInputSchema;
export namespace CounterInputSchema {
	export type Type = z.infer<CounterInputSchema>;
}
