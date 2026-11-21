import { GameClock } from "~/game-time/constant/GameClock";

/** Parses HH:mm into whole game milliseconds. Duration input also accepts a full day. */
export const readGameTimeInputFn = (
	value: string,
	kind: "clock" | "duration" = "clock",
): number | undefined => {
	const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(value.trim());
	if (match === null) return undefined;
	const hours = Number(match[1]);
	const minutes = Number(match[2] ?? 0);
	if (hours < 24) return hours * GameClock.HourMs + minutes * GameClock.MinuteMs;
	return kind === "duration" && hours === 24 && minutes === 0 ? GameClock.DayMs : undefined;
};
