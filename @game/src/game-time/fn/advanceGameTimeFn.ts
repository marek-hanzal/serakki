import { GameClock } from "~/game-time/constant/GameClock";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Projects the world clock after the given number of fixed simulation steps. */
export const advanceGameTimeFn = (timeOfDayMs: GameTimeSchema.Type, steps = 1) =>
	(timeOfDayMs + steps * GameClock.MsPerStep) % GameClock.DayMs;
