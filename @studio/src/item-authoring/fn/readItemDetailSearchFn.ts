import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemDetailSearch } from "~studio/item-authoring/type/ItemDetailSearch";

export const readItemDetailSearchFn = (search: Record<string, unknown>): ItemDetailSearch => ({
	ruleSetUid: IdSchema.safeParse(search.ruleSetUid).data,
	conditionUid: IdSchema.safeParse(search.conditionUid).data,
	counterUid: IdSchema.safeParse(search.counterUid).data,
});
