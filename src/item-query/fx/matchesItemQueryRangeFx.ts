import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import type { RangeSchema } from "~/production-condition/schema/RangeSchema";

/** Exact count bounds may settle early; candidates retain canonical Runtime occurrence order. */
export const matchesItemQueryRangeFx = Effect.fnUntraced(function* ({
	query,
	min,
	max,
	origin,
	runtime,
}: Pick<RangeSchema.Type, "query" | "min" | "max"> & {
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const local = query.distance === "spaces" ? undefined : index?.readPopulationFn(runtime.items);
	const direct = local?.bySpace.get(origin.space) ?? (local === undefined ? undefined : []);
	let population: readonly RuntimeItemSchema.Type[] = runtime.items;
	if (local === undefined && query.distance !== "spaces") {
		const prepared = Option.getOrUndefined(yield* Effect.serviceOption(ItemQueryCandidatesFx));
		if (prepared?.runtime === runtime) population = yield* prepared.readFx(origin.space);
	}
	const limit = max === undefined ? (min ?? 0) : max + 1;
	let count = 0;
	const length = direct?.length ?? population.length;
	for (let ordinal = 0; ordinal < length && count < limit; ordinal += 1) {
		const item = population[direct?.[ordinal] ?? ordinal];
		if (
			!matchesItemSelectorFn({
				item: item.item,
				selector: query.selector,
			})
		)
			continue;
		if (
			query.distance === "spaces" ||
			matchesBoardDistanceFn({
				location: item.location,
				origin,
				distance: query.distance,
			})
		)
			count += 1;
	}
	return (min === undefined || count >= min) && (max === undefined || count <= max);
});
