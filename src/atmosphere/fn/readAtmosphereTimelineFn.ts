import { readAtmosphereTimelineSegmentFn } from "~/atmosphere/fn/readAtmosphereTimelineSegmentFn";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";

/** Projects the shared daily clock into an exact appearance or one incoming blend. */
export const readAtmosphereTimelineFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	time: number,
	position?: AtmosphereSamplePosition,
) => {
	const { point, blend } = readAtmosphereTimelineSegmentFn(lighting, time);
	const from = point?.frame;
	if (blend === undefined || blend.elapsed === 0)
		return {
			from,
			spatial: false,
		};

	const { angle, irregularity } = blend.target.blend;
	return {
		from,
		to: blend.target.frame,
		progress: readAtmosphereSweepFn(
			blend.elapsed,
			{
				angle,
				irregularity,
				softness: 0.5,
			},
			position ?? {
				x: 0.5,
				y: 0.5,
				aspectRatio: 1,
			},
		),
		spatial: angle !== null,
	};
};
