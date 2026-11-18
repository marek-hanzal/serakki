import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Clock presentation stops at minute resolution while preserving the stored fraction. */
export const formatGameTimeFn = (time: GameTimeSchema.Type) =>
	`${String(Math.floor(time / 60)).padStart(2, "0")}:${String(Math.floor(time % 60)).padStart(2, "0")}`;
