import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { createLineFn } from "~/production-authoring/fn/createLineFn";

/** Creates one timed Line with its permanent identity. */
export const createProductionFn = (uid: string): ProductionDraft.Production => ({
	...createLineFn("", "", uid),
	runtimeMs: 30_000,
	default: false,
	ui: "default",
});
