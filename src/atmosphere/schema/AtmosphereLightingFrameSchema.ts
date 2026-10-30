import { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import { z } from "zod";
import { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";

/** Independent ground and Item illumination supplied by one Atmosphere phase. */
export const AtmosphereLightingFrameSchema = z
	.object({
		saturation: z
			.number()
			.min(0)
			.max(2)
			.describe(
				"Surface color saturation: 0 grayscale, 1 original, 2 vivid. Does not change incident energy.",
			),
		body: BodyShadowSchema.optional().describe(
			"Optional Sun, Moon or fixed directional shadow that removes only atmospheric ground light.",
		),
		board: AtmosphereAmbientSchema,
		items: AtmosphereAmbientSchema,
	})
	.strict()
	.meta({
		id: "AtmosphereLightingFrameSchema",
	});

export type AtmosphereLightingFrameSchema = typeof AtmosphereLightingFrameSchema;
export namespace AtmosphereLightingFrameSchema {
	export type Type = z.infer<AtmosphereLightingFrameSchema>;
}
