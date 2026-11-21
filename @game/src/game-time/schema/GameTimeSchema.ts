import { z } from "zod";
import { GameClock } from "~/game-time/constant/GameClock";

/** A world's position within its 24-hour cycle in whole game milliseconds. */
export const GameTimeSchema = z.int().nonnegative().lt(GameClock.DayMs).meta({
	id: "GameTimeSchema",
	description:
		"Whole game milliseconds since midnight, from 0 inclusive to 86,400,000 exclusive.",
});

export type GameTimeSchema = typeof GameTimeSchema;
export namespace GameTimeSchema {
	export type Type = z.infer<GameTimeSchema>;
}
