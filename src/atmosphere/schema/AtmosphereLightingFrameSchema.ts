import { z } from "zod";
import { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";

/** Independent ground and Item illumination supplied by one Atmosphere phase. */
export const AtmosphereLightingFrameSchema = z
	.object({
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
