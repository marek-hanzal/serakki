import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";

/** Copies a local definition under a caller-supplied fresh UID. */
export const duplicateLineFn = <Line extends ProductionDraft.Line>(line: Line, uid: number) => {
	const { uid: _uid, ...fields } = structuredClone(line);
	return {
		...fields,
		uid,
	};
};
