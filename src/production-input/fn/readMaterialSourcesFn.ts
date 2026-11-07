import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { matchesQueryLocationFn } from "~/item-query/fn/matchesQueryLocationFn";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { readMaterialStockFn } from "~/production-input/fn/readMaterialStockFn";

/** Applies one authored selector and reach to an operation-local eligible Board population. */
export const readMaterialSourcesFn = ({
	stock,
	query,
}: {
	readonly stock: readMaterialStockFn.Stock;
	readonly query: QuerySchema.Type;
}): readonly RuntimeItemSchema.Type[] =>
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
