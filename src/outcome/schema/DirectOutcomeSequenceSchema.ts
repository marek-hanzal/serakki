import { z } from "zod";
import { DirectOutcomeSchema } from "./DirectOutcomeSchema";
import { OutcomeSequenceSchema } from "./OutcomeSequenceSchema";

export const DirectOutcomeSequenceSchema = OutcomeSequenceSchema.extend({
	outcome: z
		.tuple(
			[
				DirectOutcomeSchema,
			],
			DirectOutcomeSchema,
		)
		.describe("One or more outcomes resolved together and applied in authored order."),
}).meta({
	id: "DirectOutcomeSequenceSchema",
	description: "An ordered Outcome sequence that runs without Line selection.",
});
export type DirectOutcomeSequenceSchema = typeof DirectOutcomeSequenceSchema;
export namespace DirectOutcomeSequenceSchema {
	export type Type = z.infer<DirectOutcomeSequenceSchema>;
}
