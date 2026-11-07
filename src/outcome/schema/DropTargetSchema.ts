import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Address one exact cell in a global Space for an Item spawn. */
export const DropTargetSchema = z
	.strictObject({
		type: z.literal("position"),
		spaceUid: IdSchema,
		...PositionSchema.shape,
	})
	.meta({
		id: "DropTargetSchema",
		description:
			"Addresses an exact cell in a global Space. Its current occupant receives the first newly placed Item through ordinary Apply/Receive.",
	});
export type DropTargetSchema = typeof DropTargetSchema;
export namespace DropTargetSchema {
	export type Type = z.infer<DropTargetSchema>;
}
