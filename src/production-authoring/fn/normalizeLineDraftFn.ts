import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** A blank Description clears the optional authored field. */
export const normalizeLineDraftFn = (line: ProductionDraft.Line): ProductionDraft.Line => ({
	...line,
	description: line.description?.trim() ? line.description : undefined,
});
