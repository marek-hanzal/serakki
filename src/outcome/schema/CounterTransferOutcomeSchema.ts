import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const CounterTransferOutcomeSchema = z
	.strictObject({
		type: z.literal("counter-transfer"),
		counterUid: IdSchema,
		available: IdSchema.optional(),
	})
	.meta({
		id: "CounterTransferOutcomeSchema",
		description:
			"Copy one Counter's value and bounds from exact Self immediately before its successful Replace to that replacement, within this plan only. No prior Replace or missing source Counter is a no-op. Other Self operations retain their original identity.",
	});
export type CounterTransferOutcomeSchema = typeof CounterTransferOutcomeSchema;
export namespace CounterTransferOutcomeSchema {
	export type Type = z.infer<CounterTransferOutcomeSchema>;
}
