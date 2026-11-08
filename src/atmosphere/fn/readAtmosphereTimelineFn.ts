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
	const { phase, blend } = readAtmosphereTimelineSegmentFn(lighting, time);
	const from = phase?.frame;
	if (blend === undefined || blend.elapsed === 0)
		return {
			from,
			spatial: false,
		};

	return {
		from,
		to: blend.target.frame,
		progress: readAtmosphereSweepFn(
			blend.elapsed,
			position ?? {
				x: 0.5,
			},
		),
		spatial: true,
	};
};
