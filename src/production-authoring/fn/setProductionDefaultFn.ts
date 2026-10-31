import type { ProductionSchema } from "~/production/schema/ProductionSchema";

/** The authored Default selects one binding, not its reusable Line definition. */
export const setProductionDefaultFn = (
	productions: readonly ProductionSchema.Type[],
	index: number,
	value: boolean,
): ProductionSchema.Type[] =>
	productions.map((production, productionIndex) => ({
		...production,
		default: productionIndex === index ? value : !value && production.default,
	}));
