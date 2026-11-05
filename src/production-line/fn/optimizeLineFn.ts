import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export const optimizeLineFn = (line: LineSchema.Type): LineSchema.Type => {
	if (line.outcome === undefined) return line;
	const outcome = optimizeOutcomeTableFn(line.outcome);
	return outcome === line.outcome
		? line
		: {
				...line,
				outcome,
			};
};
