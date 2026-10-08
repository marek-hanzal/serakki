import { Array, Effect } from "effect";
import { matchesQueryLocationFn } from "~/item-query/fn/matchesQueryLocationFn";

import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";

interface Props {
	readonly origin: BoardLocationSchema.Type;
	readonly query: QuerySchema.Type;
}

/** Selects runtime items from one pinned snapshot according to authored query reach. */
export const queryFx = Effect.fn("queryFx")(function* ({ origin, query }: Props) {
	const runtime = yield* readRuntimeFx();
	const gridItems = Array.getSomes(runtime.items.map(narrowBoardRuntimeItemFn));
	const items = gridItems.filter((item) =>
		matchesQueryLocationFn({
			location: item.location,
			origin,
			query,
		}),
	);

	return items.filter((item) =>
		matchesItemSelectorFn({
			item: item.item,
			selector: query.selector,
		}),
	);
});
