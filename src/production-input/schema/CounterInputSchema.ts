import { z } from "zod";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** One exact Self payment, committed atomically with Production start. */
export const CounterInputSchema = z
	.object({
		type: z.literal("counter"),
		counterUid: IdSchema,
		cost: CounterNumberSchema.positive().describe(
			"Positive amount paid by the exact Self without crossing its fixed minimum. Production pays at Job start. A rejected start publishes no payment.",
		),
	})
	.strict()
	.meta({
		id: "input.CounterSchema",
		description: "A Counter cost paid by the exact Item starting this Production Line.",
	});

export type CounterInputSchema = typeof CounterInputSchema;
export namespace CounterInputSchema {
	export type Type = z.infer<CounterInputSchema>;
}
