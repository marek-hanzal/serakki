import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";

/** One authored, tinted overlay whose lifetime follows the Item visual. */
export const ArtworkEffectSchema = z
	.object({
		artworkUid: IdSchema.describe("The exact Artwork resource used as the effect texture."),
		color: z
			.string()
			.regex(/^#[\da-fA-F]{6}$/u, "Use a six-digit hexadecimal color such as #FFD080.")
			.describe("The RGB tint multiplied into the Artwork texture, in #RRGGBB form."),
		scale: z
			.number()
			.min(0.25)
			.max(3)
			.describe(
				"Effect canvas size relative to the full tile, independent of artwork.scale.",
			),
		offsetX: z
			.number()
			.describe(
				"Horizontal offset from the tile center, as a percentage of the full tile; positive moves right.",
			),
		offsetY: z
			.number()
			.describe(
				"Vertical offset from the tile center, as a percentage of the full tile; positive moves down.",
			),
		intensity: z.number().min(0).max(1).describe("The effect opacity, from 0 through 1."),
		blend: z
			.enum([
				"screen",
				"multiply",
			])
			.describe("Screen lightens the board; multiply darkens it for shadows."),
	})
	.strict()
	.meta({
		id: "ArtworkEffectSchema",
		description:
			"One custom Artwork effect tinted and blended over the board with its Item visual.",
	});

export type ArtworkEffectSchema = typeof ArtworkEffectSchema;

export namespace ArtworkEffectSchema {
	export type Type = z.infer<ArtworkEffectSchema>;
}
