import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

export const AtmosphereBackgroundSecondsPerGameHour =
	(60 * SimulationStepMs) / (1000 * advanceGameTimeFn(0));
