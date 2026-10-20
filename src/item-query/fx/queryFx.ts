import { Effect } from "effect";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";

import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

type Props = {
	readonly origin: BoardLocationSchema.Type;
} & (
	| {
			readonly candidates: "board";
			readonly query: QuerySchema.Type;
	  }
	| {
			readonly candidates: "physical";
			readonly query: ConditionQuerySchema.Type;
	  }
);

/** Conditions see physical existence; actionable Board selection excludes internally held identities. */
export const queryFx = Effect.fn("queryFx")(function* ({ origin, query, candidates }: Props) {
	const runtime = yield* readRuntimeFx();
	const physicalContext = yield* createItemPhysicalContextReaderFx(runtime);
	const items: RuntimeItemSchema.Type[] = [];
	for (const item of runtime.items) {
		if (candidates === "board" && item.location.scope !== "board") continue;
		if (
			!matchesItemSelectorFn({
				item: item.item,
				selector: query.selector,
			})
		)
			continue;
		// Missing ancestry in this canonical snapshot is a broken Runtime invariant, not a query miss.
		const location = (yield* physicalContext.readFx(item).pipe(Effect.orDie)).origin;
		if (
			query.distance === "spaces" ||
			matchesBoardDistanceFn({
				location,
				origin,
				distance: query.distance,
			})
		)
			items.push(item);
	}
	return items;
});
