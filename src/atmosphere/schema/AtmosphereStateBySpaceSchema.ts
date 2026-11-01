import { AtmosphereTransitionBlendSchema } from "~/atmosphere/schema/AtmosphereTransitionBlendSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SpaceUidByInstanceSchema } from "~/game-runtime/schema/SpaceUidByInstanceSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";

const transitionFields = {
	duration: z.number().positive().max(1440),
	elapsed: z.number().nonnegative().max(1440),
};
const transitionSchema = z
	.union([
		z
			.object({
				...transitionFields,
				sweep: AtmosphereSweepSchema,
				fromAtmosphereUid: IdSchema,
				blend: z.never().optional(),
			})
			.strict(),
		z
			.object({
				...transitionFields,
				sweep: AtmosphereSweepSchema.extend({
					angle: z.null(),
				}),
				blend: AtmosphereTransitionBlendSchema,
				fromAtmosphereUid: z.never().optional(),
			})
			.strict(),
	])
	.refine((value) => value.elapsed < value.duration, {
		message: "A completed atmosphere transition must be settled.",
	});

/** Sparse per-instance selection. Every active front retains exactly one valid source, with save-backed simulation progress. */
export const AtmosphereStateBySpaceSchema = z.record(
	SpaceUidByInstanceSchema.keyType,
	z
		.object({
			atmosphereUid: IdSchema,
			transition: transitionSchema.optional(),
		})
		.strict(),
);
export type AtmosphereStateBySpaceSchema = typeof AtmosphereStateBySpaceSchema;
export namespace AtmosphereStateBySpaceSchema {
	export type Type = z.infer<AtmosphereStateBySpaceSchema>;
}
