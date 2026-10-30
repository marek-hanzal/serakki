import { z } from "zod";
import { AtmosphereLightingModeEnumSchema } from "~/atmosphere/schema/AtmosphereLightingModeEnumSchema";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { AtmosphereCycleTimingSchema } from "~/atmosphere/schema/AtmosphereCycleTimingSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";

const brightness = z
	.number()
	.min(0)
	.max(1)
	.describe(
		"Maximum combined brightness of ambient and Item lights. 1 is full white; lower values preserve a darker scene when lights overlap.",
	);

const capacity = z
	.number()
	.min(0.05)
	.max(64)
	.describe(
		"Light needed to fill shadows: ambient and competing sources fill local shadows, while local sources fill Sun/Moon shadows. Higher values retain shadows under stronger illumination. This never changes exposure or Item tint.",
	);

/** Ambient response to the shared clock and the scene-wide limit on combined light. */
export const AtmosphereLightingSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.off),
				maxBrightness: brightness,
				shadowCapacity: capacity,
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.fixed),
				maxBrightness: brightness,
				shadowCapacity: capacity,
				frame: AtmosphereLightingFrameSchema,
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.cycle),
				maxBrightness: brightness,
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
