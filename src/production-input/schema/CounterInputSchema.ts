import { z } from "zod";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** One exact payment from one instance, committed atomically by the Line's consumer. */
export const CounterInputSchema = z
	.object({
		type: z.literal("counter"),
		target: ExactItemTargetSchema,
		counterUid: IdSchema,
		cost: CounterNumberSchema.positive().describe(
			"Positive amount paid by one eligible instance without crossing its applied minimum. Production pays at Job start; a Reaction pays inside its atomic attempt. A rejected attempt publishes no payment.",
		),
	})
	.strict()
	.meta({
		id: "input.CounterSchema",
		description:
			"A Counter cost paid by this Item or one matching physical Item when its Line starts. Query candidates never pool their values.",
	});

export type CounterInputSchema = typeof CounterInputSchema;
export namespace CounterInputSchema {
	export type Type = z.infer<CounterInputSchema>;
}
