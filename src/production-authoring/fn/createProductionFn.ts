import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { createLineFn } from "~/production-authoring/fn/createLineFn";

/** Production owns its recipe from creation; both identities are supplied by its caller. */
export const createProductionFn = (uid: string, lineUid: string): ProductionDraft.Production => ({
	uid,
	line: createLineFn("", "", lineUid),
	runtimeMs: 30_000,
	default: false,
	ui: "default",
});
