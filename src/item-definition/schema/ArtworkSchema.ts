import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";

/**
 * Describes the visual representation of a game item.
 *
 * One Material owns the image and its optional surface and emission maps.
 */
export const ArtworkSchema = z
	.object({
		scale: z
			.number()
			.min(0.25)
			.max(1)
			.describe("The artwork canvas scale within its full tile, from 0.25 through 1."),
		materialUid: IdSchema.describe("The Item's Material UID."),
	})
	.strict()
	.meta({
		id: "ArtworkSchema",
		description: "The visual artwork definition for a game item.",
	});

export type ArtworkSchema = typeof ArtworkSchema;

export namespace ArtworkSchema {
	export type Type = z.infer<ArtworkSchema>;
}
