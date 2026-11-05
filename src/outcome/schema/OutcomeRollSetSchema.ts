import { z } from "zod";
import { OutcomeSetSchema } from "./OutcomeSetSchema";

/** One available weighted set is selected before its direct outcomes or rolls resolve. */
export const OutcomeRollSetSchema = z
	.object({
		type: z.literal("roll-set"),
		sets: z.tuple(
			[
				OutcomeSetSchema,
			],
			OutcomeSetSchema,
		),
	})
	.strict()
	.meta({
		id: "OutcomeRollSetSchema",
		description: "Weighted alternative sets of direct outcomes or ordered rolls.",
	});

export type OutcomeRollSetSchema = typeof OutcomeRollSetSchema;
export namespace OutcomeRollSetSchema {
	export type Type = z.infer<OutcomeRollSetSchema>;
}
