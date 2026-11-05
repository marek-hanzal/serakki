import type { ProductionSchema } from "~/production/schema/ProductionSchema";

/** A new binding starts incomplete until the author selects a local Line. */
export const createProductionFn = (uid: string): ProductionSchema.Type => ({
	uid,
	lineUid: "",
	runtimeMs: 30_000,
	default: false,
	ui: "default",
});
