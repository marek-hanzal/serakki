import { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import { z } from "zod";
import { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";
import { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";
import { AtmosphereFogSchema } from "~/atmosphere/schema/AtmosphereFogSchema";

/** One timeline appearance: independent ground, Item and decorative background appearance. */
export const AtmosphereLightingFrameSchema = z
	.object({
		fog: AtmosphereFogSchema.optional(),
		boardOcclusionColor: AtmosphereColorSchema.optional().describe(
			"Multiplicative contact shadow beneath the Board silhouette, including mask holes. Uses the Item AO mechanism; white or omission disables it. Decorative only, independent of ambient, lamps and bloom. Follows the timeline and the shared environment handoff.",
		),
		background: AtmosphereBackgroundSchema.optional().describe(
			"Independent surroundings behind the Board. Omission intentionally selects black.",
		),
		maxBrightness: z
			.number()
			.min(0)
			.max(1)
			.describe(
				"Maximum combined surface brightness of ambient and Item lights, before optical bloom. 1 is full white; lower values preserve a darker scene when lights overlap. Follows this frame's spatial and temporal transition.",
			),
		bloom: z
			.number()
			.min(0)
			.max(4)
			.describe(
				"Optical glow of the lit Board and artwork. 0 disables the glow; higher values make this frame shine more strongly. Does not add incident light.",
			),
		saturation: z
			.number()
			.min(0)
			.max(2)
			.describe(
				"Surface color saturation: 0 grayscale, 1 original, 2 vivid. Does not change incident energy.",
			),
		body: BodyShadowSchema.optional().describe(
			"Optional clock-driven Sun/Moon shadows and Material lighting. Celestial shadows remove only atmospheric ground light.",
		),
		board: AtmosphereAmbientSchema.describe(
			"Ambient light on the Board ground beneath Items, without brightening Item artwork; nearby Item lights still add to it.",
		),
		items: AtmosphereAmbientSchema.describe(
			"Baseline ambient light on Item artwork; keep it low for a darker room where lamps stand out.",
		),
	})
	.strict()
	.meta({
		id: "AtmosphereLightingFrameSchema",
	});

export type AtmosphereLightingFrameSchema = typeof AtmosphereLightingFrameSchema;
export namespace AtmosphereLightingFrameSchema {
	export type Type = z.infer<AtmosphereLightingFrameSchema>;
}
