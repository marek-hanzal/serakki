import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import type { RangeSchema } from "~/production-condition/schema/RangeSchema";

/** A bound can settle the count early, but every matching held occurrence still admits its ancestry. */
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
	const direct = local === undefined ? undefined : (local.bySpace.get(origin.space) ?? []);
	const held = local?.held ?? index?.peekDeliveryPopulationFn(runtime.items)?.held;
	let population: readonly RuntimeItemSchema.Type[] = runtime.items;
	if (local === undefined && query.distance !== "spaces") {
		const prepared = Option.getOrUndefined(yield* Effect.serviceOption(ItemQueryCandidatesFx));
		if (prepared?.runtime === runtime) population = yield* prepared.readFx(origin.space);
	}
	const limit = max === undefined ? (min ?? 0) : max + 1;
	const matchesSelectorFn = (item: RuntimeItemSchema.Type) =>
		matchesItemSelectorFn({
			item: item.item,
			selector: query.selector,
		});
	const matchesLocationFn = (location: BoardLocationSchema.Type) =>
		query.distance === "spaces" ||
		matchesBoardDistanceFn({
			location,
			origin,
			distance: query.distance,
		});

	let physical: ItemPhysicalContextFx.Service | undefined;
	const readHeldOriginFx = Effect.fnUntraced(function* (item: RuntimeItemSchema.Type) {
		if (physical === undefined) {
			const prepared = Option.getOrUndefined(
				yield* Effect.serviceOption(ItemPhysicalContextFx),
			);
			physical =
				prepared?.runtime === runtime
					? prepared
					: yield* createItemPhysicalContextReaderFx(runtime);
		}
		return (yield* physical.readFx(item).pipe(Effect.orDie)).origin;
	});

	let count = 0;
	const length = direct?.length ?? population.length;
	for (let ordinal = 0; ordinal < length && (held === undefined || count < limit); ordinal++) {
		const item = population[direct?.[ordinal] ?? ordinal];
		if (!matchesSelectorFn(item)) continue;
		const root = readPhysicalRootOriginFn(item.location);
		if (root === undefined ? held !== undefined : count >= limit) continue;
		const location = root ?? (yield* readHeldOriginFx(item));
		if (count < limit && matchesLocationFn(location)) count += 1;
	}
	// Direct roots cannot fail ancestry admission. The held cohort keeps its original order,
	// including malformed or duplicate occurrences in an unpublished draft.
	for (const ordinal of held ?? []) {
		const item = runtime.items[ordinal];
		if (!matchesSelectorFn(item)) continue;
		const location = yield* readHeldOriginFx(item);
		if (count < limit && matchesLocationFn(location)) count += 1;
	}
	return (min === undefined || count >= min) && (max === undefined || count <= max);
});
