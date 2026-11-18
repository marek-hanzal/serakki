import { z } from "zod";

import { IdSchema } from "../../game-value/schema/IdSchema.ts";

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
		materialUid: IdSchema.describe(
			"The Item's fallback Material UID; also used without a live subject.",
		),
		alternatives: z
			.array(
				z
					.object({
						conditionUid: IdSchema.describe(
							"A Condition owned by this Item, evaluated for the exact live instance.",
						),
						materialUid: IdSchema.describe(
							"The complete Material used when this is the first active alternative.",
						),
					})
					.strict(),
			)
			.optional()
			.describe(
				"Ordered visual alternatives. First active Condition wins; otherwise use the fallback. Shares scale and changes no gameplay state.",
			),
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
