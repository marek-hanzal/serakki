import { readAtmosphereTimelineSegmentFn } from "~/atmosphere/fn/readAtmosphereTimelineSegmentFn";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** The whole scene shares one linear daily blend throughout its authored window. */
export const readAtmosphereTimelineFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	time: number,
) => {
	const { phase, blend } = readAtmosphereTimelineSegmentFn(lighting, time);
	const from = phase?.frame;
	if (blend === undefined || blend.elapsed === 0)
		return {
			from,
		};

	return {
		from,
		to: blend.target.frame,
		// Fractional authored durations can round the canonical opening slightly earlier.
		progress: Math.min(1, blend.elapsed),
	};
};
