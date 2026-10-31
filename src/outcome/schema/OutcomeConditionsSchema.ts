import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Shared availability references; the consumer owns when this pair is evaluated. */
export const OutcomeConditionsSchema = z
	.object({
		enable: IdSchema.describe(
			"The Condition that must pass for this outcome or roll set to be available.",
		),
		disable: IdSchema.describe(
			"The Condition whose positive result vetoes this outcome or roll set.",
		),
	})
	.strict()
	.meta({
		id: "OutcomeConditionsSchema",
	});

export type OutcomeConditionsSchema = typeof OutcomeConditionsSchema;

export namespace OutcomeConditionsSchema {
	export type Type = z.infer<OutcomeConditionsSchema>;
}
