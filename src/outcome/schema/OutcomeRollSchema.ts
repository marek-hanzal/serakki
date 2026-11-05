import { z } from "zod";
import { RollSetSchema } from "./RollSetSchema";

/** One gated group of ordered rolls, without weighted alternatives. */
export const OutcomeRollSchema = RollSetSchema.omit({
	weight: true,
})
	.extend({
		type: z.literal("roll"),
	})
	.meta({
		id: "OutcomeRollSchema",
		description: "Ordered rolls without alternative sets.",
	});

export type OutcomeRollSchema = typeof OutcomeRollSchema;
export namespace OutcomeRollSchema {
	export type Type = z.infer<OutcomeRollSchema>;
}
