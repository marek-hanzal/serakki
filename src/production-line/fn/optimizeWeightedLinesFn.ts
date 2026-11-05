import { optimizeLineFn } from "~/production-line/fn/optimizeLineFn";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";

export const optimizeWeightedLinesFn = (
	pool: WeightedLinesSchema.Type,
): WeightedLinesSchema.Type => {
	const optimized = pool.map((candidate) => {
		const line = optimizeLineFn(candidate.line);
		return line === candidate.line
			? candidate
			: {
					...candidate,
					line,
				};
	});
	return optimized.every((candidate, index) => candidate === pool[index]) ? pool : optimized;
};
