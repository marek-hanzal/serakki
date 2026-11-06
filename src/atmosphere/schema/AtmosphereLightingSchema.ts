import { z } from "zod";
import { AtmosphereLightingModeEnumSchema } from "~/atmosphere/schema/AtmosphereLightingModeEnumSchema";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { AtmosphereCycleTimingSchema } from "~/atmosphere/schema/AtmosphereCycleTimingSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";
import { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";

const capacity = z
	.number()
	.min(0.05)
	.max(64)
	.describe(
		"Light needed to fill shadows: ambient and competing sources fill local shadows, while local sources fill Sun/Moon shadows. Higher values retain shadows under stronger illumination. This never changes exposure or Item tint.",
	);

const backgroundPeriod = z
	.number()
	.min(0)
	.max(240)
	.optional()
	.describe(
		"Shared horizontal Background drift period in game hours per Material repeat, in every lighting mode. Omission or 0 disables drift; 24 moves one tile per game day, 12 twice as fast, 48 half as fast. Phase switches retain the same drift.",
	);

/** Environment appearance follows one shared clock/front; Background keeps independent illumination. */
export const AtmosphereLightingSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.off),
				backgroundPeriod,
				boardOcclusionColor: AtmosphereLightingFrameSchema.shape.boardOcclusionColor,
				background: AtmosphereBackgroundSchema.optional(),
				fog: AtmosphereLightingFrameSchema.shape.fog,
				maxBrightness: AtmosphereLightingFrameSchema.shape.maxBrightness,
				shadowCapacity: capacity,
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.fixed),
				backgroundPeriod,
				shadowCapacity: capacity,
				frame: AtmosphereLightingFrameSchema,
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.cycle),
				backgroundPeriod,
				shadowCapacity: capacity,
				timing: AtmosphereCycleTimingSchema,
				day: AtmosphereLightingFrameSchema,
				night: AtmosphereLightingFrameSchema,
				dawn: AtmosphereLightingFrameSchema.omit({
					body: true,
				}),
				noon: AtmosphereLightingFrameSchema.omit({
					body: true,
				}),
				midnight: AtmosphereLightingFrameSchema.omit({
					body: true,
				}),
				dusk: AtmosphereLightingFrameSchema.omit({
					body: true,
				}),
				sweep: AtmosphereSweepSchema.omit({
					softness: true,
				}).describe(
					"Board-relative direction and irregularity shared by the four independently sized phase bands.",
				),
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
