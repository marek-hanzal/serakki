import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemDetailSearch } from "~studio/item-authoring/type/ItemDetailSearch";

export const readItemDetailSearchFn = (search: Record<string, unknown>): ItemDetailSearch => ({
	ruleSetUid: IdSchema.safeParse(search.ruleSetUid).data,
	conditionUid: IdSchema.safeParse(search.conditionUid).data,
	counterUid: IdSchema.safeParse(search.counterUid).data,
	intervalUid: IdSchema.safeParse(search.intervalUid).data,
	productionUid: IdSchema.safeParse(search.productionUid).data,
	interaction:
		typeof search.interaction === "number" &&
		Number.isInteger(search.interaction) &&
		search.interaction >= 0
			? search.interaction
			: undefined,
});
