import { Effect, Option } from "effect";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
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
	let ordinals: readonly number[] | undefined;
	if (query.distance !== "spaces") {
		// Never borrow preparation from a different pinned operation snapshot.
		if (prepared?.runtime === runtime) population = yield* prepared.readFx(origin.space);
		else {
			const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
			ordinals = index?.readSpaceOrdinalsFn(runtime.items, origin.space);
		}
	}
	const selected: RuntimeItemSchema.Type[] = [];
	const length = ordinals?.length ?? population.length;
	for (let cursor = 0; cursor < length; cursor += 1) {
		const item = population[ordinals?.[cursor] ?? cursor];
		if (
			matchesItemSelectorFn({
				item: item.item,
				selector: query.selector,
			}) &&
			(query.distance === "spaces" ||
				matchesBoardDistanceFn({
					location: item.location,
					origin,
					distance: query.distance,
				}))
		)
			selected.push(item);
	}
	return selected;
});
