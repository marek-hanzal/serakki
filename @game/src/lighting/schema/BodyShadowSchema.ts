import { z } from "zod";

/** Strength of the clock-driven Sun/Moon lighting, independent of nearby Item lights. */
export const BodyShadowSchema = z
	.object({
		strength: z
			.number()
			.min(0)
			.max(1)
			.describe(
				"Celestial shadow and Material lighting strength. The game clock moves the Sun and Moon and crossfades them at dawn and dusk; 0 disables their contribution.",
			),
	})
	.strict()
	.meta({
		id: "BodyShadowSchema",
	});
export type BodyShadowSchema = typeof BodyShadowSchema;
export namespace BodyShadowSchema {
	export type Type = z.infer<BodyShadowSchema>;
}
