import { z } from "zod";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

/** Artwork response is independent of physical light energy and shadow capacity. */
export const LightTintSchema = z
	.object({
		color: AtmosphereColorSchema,
		strength: z
			.number()
			.min(0)
			.max(4)
			.describe(
				"0 adds no light to the artwork; 1 matches the source strength. Values above 1 boost its colors without increasing shadow fill.",
			),
	})
	.strict()
	.meta({
		id: "LightTintSchema",
	});
export type LightTintSchema = typeof LightTintSchema;
export namespace LightTintSchema {
	export type Type = z.infer<LightTintSchema>;
}
