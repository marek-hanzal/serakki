import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Both lighting and Rules use the same circular clock segment. A blend includes its opening instant. */
export const readAtmosphereTimelineSegmentFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	time: GameTimeSchema.Type,
) => {
	const frames = lighting?.frames;
	if (frames === undefined || frames.length < 2)
		return {
			point: frames?.[0],
			blend: undefined,
		};

	const next = frames.findIndex((point) => point.time > time);
	const target = frames[next < 0 ? 0 : next]!;
	const point = frames.at(next <= 0 ? -1 : next - 1)!;
	const duration = target.blend.duration;
	// Align a fractional duration's opening to the canonical clock before testing its inclusive boundary.
	const start = Math.round((target.time + (next < 0 ? 1440 : 0) - duration) * 10000) / 10000;
	return {
		point,
		blend:
			time < start
				? undefined
				: {
						target,
						elapsed: (time - start) / duration,
					},
	};
};
