import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** The circular clock segment that presentation lighting blends across. A blend includes its opening instant. */
export const readAtmosphereTimelineSegmentFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	time: GameTimeSchema.Type,
) => {
	const phases = lighting?.phases;
	if (phases === undefined || phases.length < 2)
		return {
			phase: phases?.[0],
			blend: undefined,
		};

	const next = phases.findIndex((phase) => phase.time > time);
	const target = phases[next < 0 ? 0 : next]!;
	const phase = phases.at(next <= 0 ? -1 : next - 1)!;
	const duration = target.blend.duration;
	// Align a fractional duration's opening to the canonical clock before testing its inclusive boundary.
	const start = Math.round((target.time + (next < 0 ? 1440 : 0) - duration) * 10000) / 10000;
	return {
		phase,
		blend:
			time < start
				? undefined
				: {
						target,
						elapsed: (time - start) / duration,
					},
	};
};
