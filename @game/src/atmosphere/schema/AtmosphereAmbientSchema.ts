import { z } from "zod";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

/** Uniform baseline illumination for one kind of receiving surface. */
export const AtmosphereAmbientSchema = z
	.object({
		color: AtmosphereColorSchema.describe(
			"Ambient light color on this surface; white preserves the surface's own colors.",
		),
		intensity: z
			.number()
			.min(0)
			.max(1)
			.describe("Ambient strength on this surface: 0 adds no light, 1 is full strength."),
	})
	.strict()
	.meta({
		id: "AtmosphereAmbientSchema",
	});
