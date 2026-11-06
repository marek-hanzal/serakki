import { optimizeWeightedLinesFn } from "~/production-line/fn/optimizeWeightedLinesFn";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";

export const optimizeTimerFn = <
	Timer extends {
		readonly lines: WeightedLinesSchema.Type;
	},
>(
	timer: Timer,
): Timer => {
	const lines = optimizeWeightedLinesFn(timer.lines);
	return lines === timer.lines
		? timer
		: {
				...timer,
				lines,
			};
};
