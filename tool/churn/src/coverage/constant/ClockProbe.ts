import { GameClock } from "~/game-time/constant/GameClock";
import { Uids } from "../../world/constant/Uids";

type Pulse = {
	readonly startReached: boolean;
	readonly beforeEnd?: boolean;
	readonly allows: boolean;
};

type Window = {
	readonly title: string;
	readonly conditionUid: number;
	readonly counterUid: number;
	readonly min: number;
	readonly max: number;
	readonly wraps: boolean;
	readonly late: Pulse;
	readonly midnight: Pulse;
};

const step = GameClock.MsPerStep;
const late = GameClock.DayMs - step;

const windows: readonly Window[] = [
	{
		title: "Starts at midnight",
		conditionUid: Uids.clockMidnightCondition,
		counterUid: Uids.clockMidnightHits,
		min: 0,
		max: step,
		wraps: false,
		late: {
			startReached: true,
			beforeEnd: false,
			allows: false,
		},
		midnight: {
			startReached: true,
			beforeEnd: true,
			allows: true,
		},
	},
	{
		title: "Ends before midnight",
		conditionUid: Uids.clockLateCondition,
		counterUid: Uids.clockLateHits,
		min: step,
		max: late,
		wraps: false,
		late: {
			startReached: true,
			beforeEnd: false,
			allows: false,
		},
		midnight: {
			startReached: false,
			allows: false,
		},
	},
	{
		title: "Empty at midnight",
		conditionUid: Uids.clockEmptyCondition,
		counterUid: Uids.clockEmptyHits,
		min: 0,
		max: 0,
		wraps: false,
		late: {
			startReached: true,
			beforeEnd: false,
			allows: false,
		},
		midnight: {
			startReached: true,
			beforeEnd: false,
			allows: false,
		},
	},
	{
		title: "Ends at midnight",
		conditionUid: Uids.clockEndsAtMidnightCondition,
		counterUid: Uids.clockEndsAtMidnightHits,
		min: late,
		max: 0,
		wraps: true,
		late: {
			startReached: true,
			allows: true,
		},
		midnight: {
			startReached: false,
			beforeEnd: false,
			allows: false,
		},
	},
	{
		title: "Crosses midnight",
		conditionUid: Uids.clockCrossesMidnightCondition,
		counterUid: Uids.clockCrossesMidnightHits,
		min: late,
		max: step,
		wraps: true,
		late: {
			startReached: true,
			allows: true,
		},
		midnight: {
			startReached: false,
			beforeEnd: true,
			allows: true,
		},
	},
];

/** Both pulses have authored expectations for their Outcome and evaluated comparisons. */
export const ClockProbe = {
	armingMs: late - step,
	lateMs: late,
	contactStartMs: 6 * GameClock.HourMs,
	windows,
} as const;
