import { z } from "zod";
import { WeightedOutcomeSchema } from "./WeightedOutcomeSchema";

/** One available weighted set is selected before its direct outcomes or rolls resolve. */
export const WeightedOutcomesSchema = z
	.object({
		type: z.literal("roll-set"),
		sets: z.tuple(
			[
				WeightedOutcomeSchema,
			],
			WeightedOutcomeSchema,
		),
	})
	.strict()
	.meta({
		id: "WeightedOutcomesSchema",
		description: "Weighted alternative sets of direct outcomes or ordered rolls.",
	});

export type WeightedOutcomesSchema = typeof WeightedOutcomesSchema;
export namespace WeightedOutcomesSchema {
	export type Type = z.infer<WeightedOutcomesSchema>;
}
