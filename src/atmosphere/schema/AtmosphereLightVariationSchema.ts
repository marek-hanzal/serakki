import { z } from "zod";

/** A repeatable soft mask breaks the main light into gently changing patches. */
export const AtmosphereLightVariationSchema = z
	.object({
		seed: z.number().int().min(0).max(2147483647),
		count: z.number().int().min(1).max(16),
		width: z
			.object({
				min: z.number().min(0.01).max(2),
				max: z.number().min(0.01).max(2),
			})
			.strict()
			.refine(({ min, max }) => min <= max, "Minimum width must not exceed maximum width."),
		intensity: z
			.object({
				min: z.number().min(0).max(1),
				max: z.number().min(0).max(1),
			})
			.strict()
			.refine(
				({ min, max }) => min <= max,
				"Minimum intensity must not exceed maximum intensity.",
			),
		strength: z.number().min(0).max(1),
		softness: z.number().min(0.05).max(1),
		angle: z.number().min(-180).max(180),
		cycles: z.number().int().min(0).max(96),
	})
	.strict()
	.meta({
		id: "AtmosphereLightVariationSchema",
		description:
			"Seeded soft light patches. Widths use the larger Board dimension, angle uses degrees, strength 0 disables the mask, and integer cycles per game day keeps motion continuous through midnight. Zero cycles freezes the mask.",
	});
export type AtmosphereLightVariationSchema = typeof AtmosphereLightVariationSchema;
export namespace AtmosphereLightVariationSchema {
	export type Type = z.infer<AtmosphereLightVariationSchema>;
}
