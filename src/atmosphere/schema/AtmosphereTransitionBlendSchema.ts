import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";

/** Bounded source palette for retargeted uniform fronts; never an ever-growing transition history. */
export const AtmosphereTransitionBlendSchema = z
	.object({
		atmospheres: z.array(
			z
				.object({
					atmosphereUid: IdSchema,
					weight: z.number().positive().max(1),
				})
				.strict(),
		),
		front: z
			.object({
				fromAtmosphereUid: IdSchema,
				atmosphereUid: IdSchema,
				progress: z.number().min(0).max(1),
				sweep: AtmosphereSweepSchema,
				weight: z.number().positive().max(1),
			})
			.strict()
			.optional(),
	})
	.strict()
	.superRefine((source, context) => {
		const weight = source.atmospheres.reduce(
			(sum, entry) => sum + entry.weight,
			source.front?.weight ?? 0,
		);
		if (
			Math.abs(weight - 1) > 1e-8 ||
			new Set(source.atmospheres.map(({ atmosphereUid }) => atmosphereUid)).size !==
				source.atmospheres.length
		)
			context.addIssue({
				code: "custom",
				message:
					"An Atmosphere source palette needs unique selections with total weight one.",
			});
	})
	.meta({
		id: "AtmosphereTransitionBlendSchema",
	});
export type AtmosphereTransitionBlendSchema = typeof AtmosphereTransitionBlendSchema;
export namespace AtmosphereTransitionBlendSchema {
	export type Type = z.infer<AtmosphereTransitionBlendSchema>;
}
