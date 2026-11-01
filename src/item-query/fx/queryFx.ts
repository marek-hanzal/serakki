import { Effect } from "effect";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";

import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { isRuntimeItemQueryVisibleFn } from "~/item-query/fn/isRuntimeItemQueryVisibleFn";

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

/** Conditions exclude sleeping production contents; independent Inventory Boards remain visible. */
export const queryFx = Effect.fn("queryFx")(function* ({ origin, query, candidates }: Props) {
	const runtime = yield* readRuntimeFx();
	// Filter first so empty queries never prepare sleep visibility or ancestry lookups.
	const selected = runtime.items.filter((item) => {
		if (candidates === "board" && item.location.scope !== "board") return false;
		return matchesItemSelectorFn({
			item: item.item,
			selector: query.selector,
		});
	});
	if (selected.length === 0) return selected;
	const hasStack =
		candidates === "physical" && runtime.items.some((item) => item.location.scope === "stack");
	const itemsById = hasStack
		? new Map(
				runtime.items.map((item) => [
					item.id,
					item,
				]),
			)
		: undefined;
	const jobOwnerById = hasStack
		? new Map(
				runtime.jobs.map((job) => [
					job.id,
					job.ownerItemId,
				]),
			)
		: undefined;
	const physicalContext = yield* createItemPhysicalContextReaderFx(runtime);
	const items: RuntimeItemSchema.Type[] = [];
	for (const item of selected) {
		if (
			hasStack &&
			!isRuntimeItemQueryVisibleFn({
				itemId: item.id,
				runtime,
				itemsById,
				jobOwnerById,
			})
		)
			continue;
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
