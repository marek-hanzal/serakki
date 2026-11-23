import { GameClock } from "~/game-time/constant/GameClock";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/**
 * The circular clock segment that presentation lighting blends across: the whole scene shares one
 * linear daily blend from the current phase toward the next one. A blend opens at elapsed zero,
 * which still reads as the current phase alone.
 */
export const readAtmosphereTimelineSegmentFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	time: GameTimeSchema.Type,
) => {
	const phases = lighting?.phases;
	if (phases === undefined || phases.length < 2)
		return {
			from: phases?.[0],
		};

	const next = phases.findIndex((phase) => phase.timeOfDayMs > time);
	const to = phases[next < 0 ? 0 : next]!;
	const from = phases.at(next <= 0 ? -1 : next - 1)!;
	const { durationMs } = to.blend;
	const start = to.timeOfDayMs + (next < 0 ? GameClock.DayMs : 0) - durationMs;
	if (time <= start)
		return {
			from,
		};
	return {
		from,
		to,
		progress: (time - start) / durationMs,
	};
};
