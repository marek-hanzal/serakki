import { LightFalloffSchema } from "~/lighting/schema/LightFalloffSchema";
import { LightTintSchema } from "~/lighting/schema/LightTintSchema";
import { z } from "zod";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

/** Intrinsic illumination; material emission and bloom are independent presentation. */
export const PointLightSchema = z
	.object({
		color: AtmosphereColorSchema.describe(
			"Color of the light reaching nearby surfaces, separate from Material emission.",
		),
		falloff: LightFalloffSchema.describe(
			"Distance profile shared by ground, Items, shadows and fog.",
		),
		// Peak power, not integrated energy: changing the falloff profile can change total brightness.
		intensity: z
			.number()
			.min(0)
			.max(64)
			.describe(
				"Light power before distance falloff: a candle is about 0.18, a campfire 2.4, a torch 4; nearby lights add together.",
			),
		saturation: z
			.number()
			.min(0)
			.max(2)
			.describe(
				"Surface saturation where this source dominates: 0 grayscale, 1 original, 2 vivid. Blends by incident energy with the atmosphere and other sources.",
			),
		itemTint: LightTintSchema.describe(
			"Color and boost this source adds to nearby Item artwork, fading with distance.",
		),
		// The outer zero-light boundary.
		radius: z
			.number()
			.positive()
			.max(128)
			.describe(
				"Distance in Board cells where the light fades to zero along its falloff profile.",
			),
	})
	.strict()
	.meta({
		id: "PointLightSchema",
	});
