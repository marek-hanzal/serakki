import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import { matchesQueryLocationFn } from "~/item-query/fn/matchesQueryLocationFn";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { readLineInputAutofillStockFn } from "~/production-input/fn/readLineInputAutofillStockFn";

/** Shared source eligibility for automatic delivery and the player's available stock count. */
export const readLineInputAutofillSourcesFn = ({
	stock,
	query,
}: {
	readonly stock: readLineInputAutofillStockFn.Stock;
	readonly query: QuerySchema.Type;
}): readonly BoardRuntimeItemSchema.Type[] =>
	stock.items.filter(
		(candidate) =>
			matchesItemSelectorFn({
				item: candidate.item,
				selector: query.selector,
			}) &&
			matchesQueryLocationFn({
				location: candidate.location,
				origin: stock.origin,
				query,
			}),
	);
