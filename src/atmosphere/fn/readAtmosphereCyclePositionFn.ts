import type { AtmosphereCycleTimingSchema } from "~/atmosphere/schema/AtmosphereCycleTimingSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Samples the reference lighting curve; this coordinate never advances or changes engine time. */
export const readAtmosphereCyclePositionFn = (
	timing: AtmosphereCycleTimingSchema.Type,
	time: GameTimeSchema.Type,
) => {
	const phases = [
		timing.midnight,
		timing.dawn,
		timing.noon,
		timing.dusk,
	];
	for (const [index, phase] of phases.entries()) {
		const elapsed = (time - phase.time + 1440) % 1440;
		const span = (phases[(index + 1) % phases.length]!.time - phase.time + 1440) % 1440;
		if (elapsed >= span) continue;
		const offset =
			elapsed < phase.duration
				? (elapsed / phase.duration) * 90
				: 90 + ((elapsed - phase.duration) / (span - phase.duration)) * 270;
		return index * 360 + offset;
	}
	// Validated circular windows cover every point of the game day.
	return 0;
};
