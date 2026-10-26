import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";

/** An ordinary square Artwork plus its click point, independent of image resolution. */
export const CursorSchema = z
	.object({
		artwork: IdSchema.describe("The square Artwork resource UID used by this cursor."),
		hotspotX: z
			.number()
			.min(0)
			.max(100)
			.describe("Click point X as a percentage from the left edge."),
		hotspotY: z
			.number()
			.min(0)
			.max(100)
			.describe("Click point Y as a percentage from the top edge."),
	})
	.strict()
	.meta({
		id: "game.CursorSchema",
		description: "A custom cursor Artwork and its image-relative click point.",
	});

export type CursorSchema = typeof CursorSchema;

export namespace CursorSchema {
	export type Type = z.infer<CursorSchema>;
}
