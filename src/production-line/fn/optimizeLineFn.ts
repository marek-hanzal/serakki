import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export const optimizeLineFn = <Line extends LineSchema.Type>(
	line: Line,
): Omit<Line, "outcome"> & Pick<LineSchema.Type, "outcome"> => {
	if (line.outcome === undefined) return line;
	const outcome = optimizeOutcomeTableFn(line.outcome);
	return outcome === line.outcome
		? line
		: {
				...line,
				outcome,
			};
};
