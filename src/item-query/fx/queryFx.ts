import { Effect, Option } from "effect";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

export const queryFx = Effect.fnUntraced(function* ({
	origin,
	query,
}: {
	readonly origin: BoardLocationSchema.Type;
	readonly query: ConditionQuerySchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	const prepared = Option.getOrUndefined(yield* Effect.serviceOption(ItemQueryCandidatesFx));
	let population: readonly RuntimeItemSchema.Type[] = runtime.items;
	if (query.distance !== "spaces") {
		// Never borrow preparation from a different pinned operation snapshot.
		const current =
			prepared?.runtime === runtime ? prepared : yield* createItemQueryCandidatesFx(runtime);
		population = yield* current.readFx(origin.space);
	}
	return population.filter(
		(item) =>
			matchesItemSelectorFn({
				item: item.item,
				selector: query.selector,
			}) &&
			(query.distance === "spaces" ||
				matchesBoardDistanceFn({
					location: item.location,
					origin,
					distance: query.distance,
				})),
	);
});
