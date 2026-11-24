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
			.describe(
				"Image size inside one Board tile: 1 uses the full canvas, 0.5 half; occupied cells never change.",
			),
		materialUid: IdSchema.describe(
			"The Item's usual Material, used when no Variant's Condition is met and without a live subject, as in catalogue and reference previews.",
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
				"Ordered visual Variants: the first whose Condition is met supplies the Material, otherwise the fallback does; all share Scale and change no gameplay state.",
			),
	})
	.strict()
	.meta({
		id: "ArtworkSchema",
		description: "The visual artwork definition for a game item.",
	});
