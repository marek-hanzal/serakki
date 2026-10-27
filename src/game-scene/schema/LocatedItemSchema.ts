import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Current visual center in normalized canvas coordinates, and its canonical Board cell. */
export const LocatedItemSchema = z.strictObject({
	itemId: IdSchema,
	itemUid: IdSchema,
	x: z.number(),
	y: z.number(),
	cell: PositionSchema,
	moving: z.boolean(),
});

export type LocatedItemSchema = typeof LocatedItemSchema;
export namespace LocatedItemSchema {
	export type Type = z.infer<LocatedItemSchema>;
}
