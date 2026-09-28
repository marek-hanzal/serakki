import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** Copies a line under a caller-supplied fresh UID, retaining Clock and clearing Default. */
export const duplicateLineFn = (line: ProductionDraft.Line, uid: string): ProductionDraft.Line => ({
	...structuredClone(line),
	uid,
	default: false,
});
