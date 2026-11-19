import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";

/** A blank Description clears the optional authored field. */
export const normalizeLineDraftFn = <Line extends ProductionDraft.Line>({
	description,
	...line
}: Line) => ({
	...line,
	description: description?.trim() ? description : undefined,
});
