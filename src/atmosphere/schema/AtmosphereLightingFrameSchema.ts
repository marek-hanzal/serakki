import { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import { z } from "zod";
import { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";

/** Independent ground and Item illumination supplied by one Atmosphere phase. */
export const AtmosphereLightingFrameSchema = z
	.object({
		body: BodyShadowSchema.optional().describe(
			"Optional Sun, Moon or fixed directional shadow that takes over when competing light fills local shadows.",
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
