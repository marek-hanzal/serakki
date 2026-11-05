import { z } from "zod";
import { RollSetSchema } from "./RollSetSchema";

/** One available weighted set is selected before its ordered rolls run. */
export const OutcomeRollSetSchema = z
	.object({
		type: z.literal("roll-set"),
		sets: z.tuple(
			[
				RollSetSchema,
			],
			RollSetSchema,
		),
	})
	.strict()
	.meta({
		id: "OutcomeRollSetSchema",
		description: "Weighted alternative sets of ordered rolls.",
	});

export type OutcomeRollSetSchema = typeof OutcomeRollSetSchema;
export namespace OutcomeRollSetSchema {
	export type Type = z.infer<OutcomeRollSetSchema>;
}
