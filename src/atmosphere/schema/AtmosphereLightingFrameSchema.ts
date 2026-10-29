import { z } from "zod";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

/** A complete light treatment; day and night each own their ground, ambient, band and cast shadow. */
export const AtmosphereLightingFrameSchema = z
	.object({
		board: z
			.object({
				a: AtmosphereColorSchema,
				b: AtmosphereColorSchema,
				brightness: z.number().min(0).max(2),
				saturation: z.number().min(0).max(2),
			})
			.strict(),
		ambient: z
			.object({
				color: AtmosphereColorSchema,
				intensity: z.number().min(0).max(1),
			})
			.strict(),
		band: z
			.object({
				color: AtmosphereColorSchema,
				intensity: z.number().min(0).max(1),
				width: z.number().min(0.1).max(2),
				softness: z.number().min(0.05).max(1),
			})
			.strict(),
		shadow: z
			.object({
				color: AtmosphereColorSchema,
				intensity: z.number().min(0).max(1),
				length: z.number().min(0.1).max(3),
			})
			.strict(),
	})
	.strict()
	.meta({
		id: "AtmosphereLightingFrameSchema",
	});
export type AtmosphereLightingFrameSchema = typeof AtmosphereLightingFrameSchema;
export namespace AtmosphereLightingFrameSchema {
	export type Type = z.infer<AtmosphereLightingFrameSchema>;
}
