import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** Saved activation state and ordinal belong to one exact instance and Reaction use. */
export const ReactionStateSchema = z
	.object({
		status: z.enum([
			"armed",
			"waiting",
			"fired",
			"faulted",
		]),
		sequence: NonNegativeIntegerSchema,
	})
	.strict()
	.meta({
		id: "ReactionStateSchema",
	});

export type ReactionStateSchema = typeof ReactionStateSchema;
export namespace ReactionStateSchema {
	export type Type = z.infer<ReactionStateSchema>;
}
