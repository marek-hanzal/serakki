import { z } from "zod";
import { OutcomeSchema } from "./OutcomeSchema";

/** An ordered result without a set selection or shared probability check. */
export const OutcomeSequenceSchema = z
	.strictObject({
		type: z.literal("sequence"),
		outcome: z
			.array(OutcomeSchema)
			.describe(
				"Outcomes applied in authored order; an empty sequence intentionally does nothing.",
			),
	})
	.meta({
		id: "OutcomeSequenceSchema",
		description: "Direct ordered outcomes without rolls or weighted alternatives.",
	});
export type OutcomeSequenceSchema = typeof OutcomeSequenceSchema;
export namespace OutcomeSequenceSchema {
	export type Type = z.infer<OutcomeSequenceSchema>;
}
