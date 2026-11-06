import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeSchema } from "./OutcomeSchema";

/** An ordered result without a set selection or shared probability check. */
export const OutcomeSequenceSchema = z
	.strictObject({
		type: z.literal("sequence"),
		available: IdSchema.optional(),
		outcome: z
			.tuple(
				[
					OutcomeSchema,
				],
				OutcomeSchema,
			)
			.describe("One or more outcomes resolved together and applied in authored order."),
	})
	.meta({
		id: "OutcomeSequenceSchema",
		description: "Direct ordered outcomes without rolls or weighted alternatives.",
	});
export type OutcomeSequenceSchema = typeof OutcomeSequenceSchema;
export namespace OutcomeSequenceSchema {
	export type Type = z.infer<OutcomeSequenceSchema>;
}
