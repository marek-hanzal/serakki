import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readTimerLineEntriesFn } from "~/item-schedule/fn/readTimerLineEntriesFn";

export namespace readSpaceLineEntriesFn {
	export interface Owner {
		readonly lines: readonly LineSchema.Type[];
		readonly interval?: IntervalSchema.Type;
		readonly lifetime?: LifetimeSchema.Type;
	}
}

/** Enumerates authored Line bodies relative to the exact Space definition. */
export const readSpaceLineEntriesFn = (space: readSpaceLineEntriesFn.Owner) => [
	...space.lines.map((line, index) => ({
		line,
		path: [
			"lines",
			index,
		] satisfies Array<string | number>,
	})),
	...readTimerLineEntriesFn(space),
];
