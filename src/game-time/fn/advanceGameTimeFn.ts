import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

const gameMinutesPerStep = (1440 * SimulationStepMs) / (64 * 60 * 1000);

/** Advances exactly one simulation step, including when the world has no Items or work. */
export const advanceGameTimeFn = (time: GameTimeSchema.Type, steps = 1) =>
	// The 100 ms quantum is exactly 0.0375 game minutes. Decimal rounding prevents boundary drift.
	steps === 0
		? time
		: ((Math.round((time + gameMinutesPerStep) * 10000) +
				(steps - 1) * Math.round(gameMinutesPerStep * 10000)) %
				14400000) /
			10000;
