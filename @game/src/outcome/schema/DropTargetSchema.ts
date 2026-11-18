import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Address a placement anchor in a global Space for an Item spawn. */
export const DropTargetSchema = z
	.strictObject({
		type: z.literal("position"),
		spaceUid: IdSchema,
		...PositionSchema.shape,
	})
	.meta({
		id: "DropTargetSchema",
		description:
			"Addresses the placement anchor in a global Space. The complete quantity uses ordinary nearest-empty placement; spawning never invokes Apply/Receive.",
	});
export type DropTargetSchema = typeof DropTargetSchema;
export namespace DropTargetSchema {
	export type Type = z.infer<DropTargetSchema>;
}
