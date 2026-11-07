import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

export const optimizeProductionLineFn = <Line extends ProductionLineSchema.Type>(
	line: Line,
): Omit<Line, "outcome"> & Pick<ProductionLineSchema.Type, "outcome"> => {
	if (line.outcome === undefined) return line;
	const outcome = optimizeOutcomeTableFn(line.outcome);
	return outcome === line.outcome
		? line
		: {
				...line,
				outcome,
			};
};
