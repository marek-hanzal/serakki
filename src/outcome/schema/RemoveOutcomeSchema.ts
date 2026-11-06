import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";

/** Removes exact Self without selecting another Item or running ending actions. */
export const RemoveOutcomeSchema = z
	.object({
		type: z.literal("remove"),
		available: IdSchema.optional(),
	})
	.strict()
	.meta({
		id: "RemoveOutcomeSchema",
		description:
			"Remove exact Self and its owned state. Return reservations and buffered materials strictly; insufficient capacity blocks the entire operation.",
	});

export type RemoveOutcomeSchema = typeof RemoveOutcomeSchema;
export namespace RemoveOutcomeSchema {
	export type Type = z.infer<RemoveOutcomeSchema>;
}
