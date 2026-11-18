import { AtmosphereBackgroundModeEnumSchema } from "~/atmosphere/schema/AtmosphereBackgroundModeEnumSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";
import { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";

/** Decorative surroundings, independently illuminated; no Board cell or gameplay light. */
export const AtmosphereBackgroundSchema = z
	.object({
		mode: AtmosphereBackgroundModeEnumSchema,
		visible: z
			.boolean()
			.describe(
				"Explicit background visibility. Hidden appearances blend to black, including their Material emission and Glow.",
			),
		color: AtmosphereColorSchema.optional().describe(
			"Opaque color behind Material alpha. Omission means black.",
		),
		materialUid: IdSchema.optional().describe(
			"Optional Material from the project catalog, including its actual surface maps, emission and Glow.",
		),
		scale: z
			.number()
			.min(0.5)
			.max(16)
			.describe(
				"Material image width in Board cells at camera zoom 1. The original aspect ratio is preserved. Parallax uses an affine quarter-depth projection of camera pan and zoom.",
			),
		bloom: z
			.number()
			.min(0)
			.max(4)
			.describe(
				"Multiplier of the Material's existing Emissive and Glow optical halos: 0 disables halos, 1 preserves them, 4 quadruples them. Direct emission, halo radius and incident light remain unchanged. Without Material emission this creates no new source.",
			),
		illumination: AtmosphereAmbientSchema.describe(
			"Background-only incident light. Independent of Off/Fixed/Board/Item illumination; excludes local Item lamps and shadows.",
		),
		maxBrightness: z
			.number()
			.min(0)
			.max(1)
			.describe(
				"Background Material brightness limit, before its optical bloom. Does not darken the authored background color.",
			),
		saturation: z
			.number()
			.min(0)
			.max(2)
			.describe(
				"Background Material reflected-color saturation; emission retains Material ownership.",
			),
	})
	.strict()
	.meta({
		id: "AtmosphereBackgroundSchema",
	});

export type AtmosphereBackgroundSchema = typeof AtmosphereBackgroundSchema;
export namespace AtmosphereBackgroundSchema {
	export type Type = z.infer<AtmosphereBackgroundSchema>;
}
