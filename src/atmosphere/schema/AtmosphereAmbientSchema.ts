import { z } from "zod";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

/** Uniform baseline illumination for one kind of receiving surface. */
export const AtmosphereAmbientSchema = z
	.object({
		color: AtmosphereColorSchema,
		intensity: z.number().min(0).max(1),
	})
	.strict()
	.meta({
		id: "AtmosphereAmbientSchema",
	});

export type AtmosphereAmbientSchema = typeof AtmosphereAmbientSchema;
export namespace AtmosphereAmbientSchema {
	export type Type = z.infer<AtmosphereAmbientSchema>;
}
