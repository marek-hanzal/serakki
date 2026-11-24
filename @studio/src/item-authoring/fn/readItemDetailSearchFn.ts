import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemDetailSearch } from "~studio/item-authoring/type/ItemDetailSearch";

/** Admits the Item View search; an invalid key is dropped rather than failing the route. */
export const readItemDetailSearchFn = (search: Record<string, unknown>): ItemDetailSearch => ({
	ruleSetUid: IdSchema.safeParse(search.ruleSetUid).data,
	conditionUid: IdSchema.safeParse(search.conditionUid).data,
	counterUid: IdSchema.safeParse(search.counterUid).data,
	entryUid: IdSchema.safeParse(search.entryUid).data,
});
