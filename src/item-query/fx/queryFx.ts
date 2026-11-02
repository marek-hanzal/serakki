import { Effect, Option } from "effect";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";

import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";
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

/** Physical candidates include held material at its canonical physical origin. */
export const queryFx = Effect.fnUntraced(function* ({ origin, query, candidates }: Props) {
	const runtime = yield* readRuntimeFx();
	const prepared = Option.getOrUndefined(yield* Effect.serviceOption(ItemQueryCandidatesFx));
	// A nested caller may pin a different draft; old preparation must never become its population.
	let population: readonly RuntimeItemSchema.Type[] = runtime.items;
	if (query.distance !== "spaces") {
		const current =
			prepared?.runtime === runtime ? prepared : yield* createItemQueryCandidatesFx(runtime);
		population = yield* current.readFx(origin.space);
	}
	// Filter first so empty queries never prepare ancestry lookups.
	const selected = population.filter((item) => {
		if (candidates === "board" && item.location.scope !== "board") return false;
		return matchesItemSelectorFn({
			item: item.item,
			selector: query.selector,
		});
	});
	if (selected.length === 0) return selected;
	const sharedPhysical = Option.getOrUndefined(
		yield* Effect.serviceOption(ItemPhysicalContextFx),
	);
	const physicalContext =
		sharedPhysical?.runtime === runtime
			? sharedPhysical
			: yield* createItemPhysicalContextReaderFx(runtime);
	const items: RuntimeItemSchema.Type[] = [];
	for (const item of selected) {
		// Direct roots need no Effect traversal per candidate; held Items still resolve and validate ancestry.
		const location =
			readPhysicalRootOriginFn(item.location) ??
			(yield* physicalContext.readFx(item).pipe(Effect.orDie)).origin;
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
