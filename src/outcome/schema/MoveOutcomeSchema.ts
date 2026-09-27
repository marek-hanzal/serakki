import { z } from "zod";
import { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import { OutcomeRuleSchema } from "./OutcomeRuleSchema";

/** Move the outcome owner within its Board, or merge into an eligible occupied cell. */
export const MoveOutcomeSchema = z
	.object({
		type: z.literal("move"),
		distance: DistanceSchema.exclude([
			"Self",
		]),
		rules: z.array(OutcomeRuleSchema),
	})
	.strict()
	.meta({
		id: "MoveOutcomeSchema",
		description:
			"Move the existing outcome owner to a random eligible Board cell at the selected Chebyshev distance; an occupied cell is eligible only for a source-owned merge.",
	});
export type MoveOutcomeSchema = typeof MoveOutcomeSchema;
export namespace MoveOutcomeSchema {
	export type Type = z.infer<MoveOutcomeSchema>;
}
