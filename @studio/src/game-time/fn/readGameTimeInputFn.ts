import { GameClock } from "~/game-time/constant/GameClock";

/** Clocks return game milliseconds before midnight. Durations return game minutes up to one full day. */
export const readGameTimeInputFn = (
	value: string,
	kind: "clock" | "duration" = "clock",
): number | undefined => {
	const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(value.trim());
	if (match === null) return undefined;
	const hours = Number(match[1]);
	const minutes = Number(match[2] ?? 0);
	if (hours < 24) {
		const totalMinutes = hours * 60 + minutes;
		return kind === "duration" ? totalMinutes : totalMinutes * GameClock.MinuteMs;
	}
	return kind === "duration" && hours === 24 && minutes === 0 ? 1440 : undefined;
};
