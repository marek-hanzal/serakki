import { z } from "zod";

/** A directional shadow supplied by the Atmosphere, independent of nearby Item lights. */
export const BodyShadowSchema = z
	.object({
		angle: z
			.number()
			.min(0)
			.max(360)
			.describe(
				"Fixed shadow direction or center of the 90-degree Day/Night arc in Board coordinates: 0 +X, 90 +Y, 180 −X, 270 −Y.",
			),
		strength: z
			.number()
			.min(0)
			.max(1)
			.describe(
				"Shadow opacity. Day/Night mode blends Sun and Moon during dawn/dusk. Global shadows combine with local shadows; 0 hides this body.",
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
