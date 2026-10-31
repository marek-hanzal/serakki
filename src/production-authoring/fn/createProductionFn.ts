import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";
import { readConstantConditionUidFn } from "~/condition/fn/readConstantConditionUidFn";

/** A new binding starts incomplete until the author selects a local Line. */
export const createProductionFn = (
	uid: string,
	catalog: Pick<ItemSchema.Type, "conditions" | "ruleSets">,
): ProductionSchema.Type => ({
	uid,
	lineUid: "",
	runtimeMs: 30_000,
	default: false,
	ui: "default",
	show: readConstantConditionUidFn(true, catalog) ?? "",
	hide: readConstantConditionUidFn(false, catalog) ?? "",
});
