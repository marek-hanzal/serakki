import { z } from "zod";
import { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Move the outcome owner within its Board, or interaction into an eligible occupied cell. */
export const MoveOutcomeSchema = z
	.object({
		type: z.literal("move"),
		distance: DistanceSchema.exclude([
			"Any",
			"Self",
		]),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "MoveOutcomeSchema",
		description:
			"Move the existing outcome owner to a random eligible Board cell at the selected Chebyshev distance. An occupied cell may trigger a matching source-owned interaction or receiver-owned Space transport; the source-owned match takes precedence and transport can carry the same instance to another Space or Inventory. No eligible cell means no movement.",
	});
export type MoveOutcomeSchema = typeof MoveOutcomeSchema;
export namespace MoveOutcomeSchema {
	export type Type = z.infer<MoveOutcomeSchema>;
}
