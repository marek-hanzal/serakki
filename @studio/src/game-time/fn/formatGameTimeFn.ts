import { GameClock } from "~/game-time/constant/GameClock";

/** Presents game milliseconds at minute resolution while preserving the stored clock value. */
export const formatGameTimeFn = (gameMilliseconds: number) => {
	const minutes = Math.floor(gameMilliseconds / GameClock.MinuteMs);
	return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
};
