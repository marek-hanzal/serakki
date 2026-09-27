import { z } from "zod";
import { RollSetSchema } from "~/outcome/schema/RollSetSchema";

/**
 * A named result produced by a gameplay source such as a production line or stash.
 */
export const OutcomeTableSchema = z
	.tuple(
		[
			RollSetSchema,
		],
		RollSetSchema,
	)
	.meta({
		id: "OutcomeTableSchema",
		description: "One or more alternative roll sets produced by a gameplay source.",
	});

export type OutcomeTableSchema = typeof OutcomeTableSchema;

export namespace OutcomeTableSchema {
	export type Type = z.infer<OutcomeTableSchema>;
}
