import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { optimizeWeightedLinesFn } from "./optimizeWeightedLinesFn";

/** Flatten a singleton only when the direct consumer can preserve its requirements. */
export const optimizeLinePoolFn = (
	pool: WeightedLinesSchema.Type,
	translatedLineUids?: ReadonlySet<string>,
	options?: {
		readonly carryAvailability: boolean;
	},
): WeightedLinesSchema.Type | DirectOutcomeSequenceSchema.Type => {
	const lines = optimizeWeightedLinesFn(pool);
	if (lines.length !== 1) return lines;
	const [line] = lines;
	if (
		line.input.length > 0 ||
		(line.available !== undefined && options?.carryAvailability !== true) ||
		line.description !== undefined ||
		translatedLineUids?.has(line.uid)
	)
		return lines;
	const sequence = DirectOutcomeSequenceSchema.safeParse(line.outcome);
	if (!sequence.success) return lines;
	return line.available === undefined
		? sequence.data
		: {
				...sequence.data,
				available: line.available,
			};
};
