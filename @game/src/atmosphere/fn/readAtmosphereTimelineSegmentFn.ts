import { GameClock } from "~/game-time/constant/GameClock";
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

	const next = phases.findIndex((phase) => phase.timeOfDayMs > time);
	const target = phases[next < 0 ? 0 : next]!;
	const phase = phases.at(next <= 0 ? -1 : next - 1)!;
	const durationMs = Math.round(target.blend.duration * GameClock.MinuteMs);
	const start = target.timeOfDayMs + (next < 0 ? GameClock.DayMs : 0) - durationMs;
	return {
		phase,
		blend:
			time < start
				? undefined
				: {
						target,
						elapsed: (time - start) / durationMs,
					},
	};
};
