import { z } from "zod";
import { AtmosphereLightingModeEnumSchema } from "~/atmosphere/schema/AtmosphereLightingModeEnumSchema";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { AtmosphereCycleTimingSchema } from "~/atmosphere/schema/AtmosphereCycleTimingSchema";

const brightness = z
	.number()
	.min(0)
	.max(1)
	.describe(
		"Maximum combined brightness of ambient and Item lights. 1 is full white; lower values preserve a darker scene when lights overlap.",
	);

/** Ambient response to the shared clock and the scene-wide limit on combined light. */
export const AtmosphereLightingSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.off),
				maxBrightness: brightness,
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.fixed),
				maxBrightness: brightness,
				frame: AtmosphereLightingFrameSchema,
			})
			.strict(),
		z
			.object({
				type: z.literal(AtmosphereLightingModeEnumSchema.enum.cycle),
				maxBrightness: brightness,
				timing: AtmosphereCycleTimingSchema,
				day: AtmosphereLightingFrameSchema,
				night: AtmosphereLightingFrameSchema,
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
