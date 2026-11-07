import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";

import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** One concrete board-space location usable as a spatial gameplay origin. */
export const BoardLocationSchema = z
	.object({
		scope: z.literal("board"),
		space: IdSchema.describe("The explicit board space containing the item."),
		position: PositionSchema.describe("The coordinates inside the board space."),
	})
	.strict()
	.meta({
		id: "BoardLocationSchema",
		description: "One concrete board-space location usable as a spatial gameplay origin.",
	});

export type BoardLocationSchema = typeof BoardLocationSchema;

export namespace BoardLocationSchema {
	export type Type = z.infer<BoardLocationSchema>;
}
