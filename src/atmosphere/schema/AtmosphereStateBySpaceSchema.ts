import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SpaceUidByInstanceSchema } from "~/game-runtime/schema/SpaceUidByInstanceSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";

/** Sparse per-Space overrides. Absence follows the active Space; a running front persists its simulation-time progress. */
export const AtmosphereStateBySpaceSchema = z.record(
	SpaceUidByInstanceSchema.keyType,
	z
		.object({
			atmosphereUid: IdSchema,
			transition: z
				.object({
					fromAtmosphereUid: IdSchema.optional(),
					duration: z.number().positive().max(1440),
					elapsed: z.number().nonnegative().max(1440),
					sweep: AtmosphereSweepSchema,
				})
				.strict()
				.refine((value) => value.elapsed < value.duration, {
					message: "A completed atmosphere transition must be settled.",
				})
				.optional(),
		})
		.strict(),
);
export type AtmosphereStateBySpaceSchema = typeof AtmosphereStateBySpaceSchema;
export namespace AtmosphereStateBySpaceSchema {
	export type Type = z.infer<AtmosphereStateBySpaceSchema>;
}
