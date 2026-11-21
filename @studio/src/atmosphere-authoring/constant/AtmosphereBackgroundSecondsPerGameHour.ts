import { GameClock } from "~/game-time/constant/GameClock";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

export const AtmosphereBackgroundSecondsPerGameHour =
	(GameClock.HourMs * SimulationStepMs) / (1000 * GameClock.MsPerStep);
