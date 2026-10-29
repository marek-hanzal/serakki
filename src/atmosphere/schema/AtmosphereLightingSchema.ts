import { z } from "zod";
import { AtmosphereLightingModeEnumSchema } from "~/atmosphere/schema/AtmosphereLightingModeEnumSchema";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";
import { AtmosphereCycleTimingSchema } from "~/atmosphere/schema/AtmosphereCycleTimingSchema";
import { AtmosphereLightVariationSchema } from "~/atmosphere/schema/AtmosphereLightVariationSchema";

const accent = z
	.object({
		color: AtmosphereColorSchema,
		intensity: z.number().min(0).max(1),
	})
	.strict();

/** Presentation response to the shared clock; fixed lighting owns a pose, never a second time. */
export const AtmosphereLightingSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.off),
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.fixed),
				frame: AtmosphereLightingFrameSchema,
				variation: AtmosphereLightVariationSchema,
				position: z
					.object({
						x: z.number().min(-1).max(2),
						y: z.number().min(-1).max(2),
						angle: z.number().min(-180).max(180),
					})
					.strict(),
				shadowOffset: z.number().min(-2).max(2),
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.cycle),
				timing: AtmosphereCycleTimingSchema,
				variation: AtmosphereLightVariationSchema,
				day: AtmosphereLightingFrameSchema,
				night: AtmosphereLightingFrameSchema,
				dawn: accent,
				dusk: accent,
			})
			.strict(),
	])
	.meta({
		id: "AtmosphereLightingSchema",
	});
export type AtmosphereLightingSchema = typeof AtmosphereLightingSchema;
export namespace AtmosphereLightingSchema {
	export type Type = z.infer<AtmosphereLightingSchema>;
}
