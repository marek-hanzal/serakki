import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { optimizeWeightedLinesFn } from "~/production-line/fn/optimizeWeightedLinesFn";

export const optimizeTimerFn = <Timer extends IntervalSchema.Type | LifetimeSchema.Type>(
	timer: Timer | undefined,
): Timer | undefined => {
	if (timer === undefined) return undefined;
	const lines = optimizeWeightedLinesFn(timer.lines);
	return lines === timer.lines
		? timer
		: {
				...timer,
				lines,
			};
};
