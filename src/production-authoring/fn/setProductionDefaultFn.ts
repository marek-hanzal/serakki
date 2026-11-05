import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** Default selects one Production without changing its owned recipe. */
export const setProductionDefaultFn = (
	productions: readonly ProductionDraft.Production[],
	index: number,
	value: boolean,
): ProductionDraft.Production[] =>
	productions.map((production, productionIndex) => ({
		...production,
		default: productionIndex === index ? value : !value && production.default,
	}));
