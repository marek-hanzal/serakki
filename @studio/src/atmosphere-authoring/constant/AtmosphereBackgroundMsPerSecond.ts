import { GameClock } from "~/game-time/constant/GameClock";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

/** Game milliseconds per real second at normal playback speed. */
export const AtmosphereBackgroundMsPerSecond = (1_000 * GameClock.MsPerStep) / SimulationStepMs;
