import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** Copies a local definition under a caller-supplied fresh UID. */
export const duplicateLineFn = <Line extends ProductionDraft.Line>(line: Line, uid: string) => {
	const { uid: _uid, ...fields } = structuredClone(line);
	return {
		...fields,
		uid,
	};
};
