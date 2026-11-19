import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { optimizeOutcomeTableFn } from "~studio/outcome/fn/optimizeOutcomeTableFn";

export const optimizeProductionLineFn = <Line extends ProductionLineSchema.Type>(
	line: Line,
): Omit<Line, "outcome"> & Pick<ProductionLineSchema.Type, "outcome"> => {
	const outcome = optimizeOutcomeTableFn(line.outcome);
	return outcome === line.outcome
		? line
		: {
				...line,
				outcome,
			};
};
