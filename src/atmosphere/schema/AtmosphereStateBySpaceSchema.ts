import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SpaceUidByInstanceSchema } from "~/game-runtime/schema/SpaceUidByInstanceSchema";

const transitionSchema = z
	.object({
		fromAtmosphereUid: IdSchema,
		duration: z.number().positive().max(1440),
		elapsed: z.number().nonnegative().max(1440),
	})
	.strict()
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
