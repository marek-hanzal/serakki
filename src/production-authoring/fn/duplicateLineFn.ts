import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** Copies a local definition under a caller-supplied fresh UID. */
export const duplicateLineFn = (line: ProductionDraft.Line, uid: string): ProductionDraft.Line => ({
	...structuredClone(line),
	uid,
});
