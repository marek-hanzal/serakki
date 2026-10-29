import { z } from "zod";

/** A directional shadow supplied by the Atmosphere, independent of nearby Item lights. */
export const BodyShadowSchema = z
	.object({
		angle: z
			.number()
			.min(0)
			.max(360)
			.describe(
				"Fixed shadow direction, or center of the 120-degree moving arc in Day/Night mode: 0 right, 90 down, 180 left, 270 up.",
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
