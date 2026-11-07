import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { readTimerLinesFn } from "./readTimerLinesFn";

/** Enumerates each Interval's Lines and gates relative to its authored owner. */
export const readTimerLineEntriesFn = (owner: {
	readonly interval?: readonly IntervalSchema.Type[];
}) =>
	(owner.interval ?? []).flatMap((timer, timerIndex) =>
		(readTimerLinesFn(timer) ?? []).map((line, index) => ({
			line,
			available: line.available,
			path: [
				"interval",
				timerIndex,
				"lines",
				index,
			] satisfies Array<string | number>,
		})),
	);
