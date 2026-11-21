const minuteMs = 60_000;
const hourMs = 60 * minuteMs;

export const GameClock = {
	MinuteMs: minuteMs,
	HourMs: hourMs,
	DayMs: 24 * hourMs,
	MsPerStep: 2_250,
} as const;
