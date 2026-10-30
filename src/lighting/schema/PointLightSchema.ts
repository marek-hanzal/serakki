import { LightTintSchema } from "~/lighting/schema/LightTintSchema";
import { z } from "zod";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

/** Intrinsic emission; the Artwork glow is an independent decorative effect. */
export const PointLightSchema = z
	.object({
		color: AtmosphereColorSchema,
		intensity: z.number().min(0).max(64),
		saturation: z
			.number()
			.min(0)
			.max(2)
			.describe(
				"Surface saturation where this source dominates: 0 grayscale, 1 original, 2 vivid. Blends by incident energy with the atmosphere and other sources.",
			),
		selfTint: LightTintSchema.describe(
			"Color and boost applied to this light source’s own artwork.",
		),
		itemTint: LightTintSchema.describe(
			"Color and boost this source adds to nearby Item artwork, fading with distance.",
		),
		radius: z.number().positive().max(128),
	})
	.strict()
	.meta({
		id: "PointLightSchema",
	});
export type PointLightSchema = typeof PointLightSchema;
export namespace PointLightSchema {
	export type Type = z.infer<PointLightSchema>;
}
