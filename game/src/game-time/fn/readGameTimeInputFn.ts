import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Clocks stop before midnight; durations may include one complete game day. */
export const readGameTimeInputFn = (
	value: string,
	kind: "clock" | "duration" = "clock",
): GameTimeSchema.Type | undefined => {
	const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(value.trim());
	if (match === null) return undefined;
	const hours = Number(match[1]);
	const minutes = Number(match[2] ?? 0);
	if (hours < 24) return hours * 60 + minutes;
	return kind === "duration" && hours === 24 && minutes === 0 ? 1440 : undefined;
};
