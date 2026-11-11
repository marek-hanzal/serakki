import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { readBoardPlacementLocationsFx } from "./readBoardPlacementLocationsFx";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { Effect } from "effect";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { readInventoryCycleItemsFn } from "~/space/fn/readInventoryCycleItemsFn";

/** Moves an existing Board identity in the caller's candidate, preserving all owned state. */
export const relocateBoardItemFx = Effect.fnUntraced(function* ({
	itemId,
	origin,
	originItemId,
	runtime,
	placement = "drop",
	exact = false,
}: {
	readonly itemId: IdSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly originItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly placement?: PlacementSchema.Type;
	/** Fixture relocation rejects an unavailable exact cell instead of using nearest-empty. */
	readonly exact?: boolean;
}) {
	const item = yield* readRuntimeItemByIdFx({
		itemId,
		runtime,
	});
	yield* assertItemAvailableFx(item);
	if (
		item.inventories !== undefined &&
		readInventoryCycleItemsFn({
			items: runtime.items,
			placement: {
				item,
				space: origin.space,
			},
		}).has(item)
	)
		return yield* new PlacementUnavailableError({
			reason: PlacementUnavailableError.Reason.OwnInventory,
		});
	const [location] = yield* readBoardPlacementLocationsFx({
		origin,
		placement,
		quantity: 1,
		runtime: {
			...runtime,
			items: runtime.items.filter((candidate) => candidate.id !== item.id),
		},
	});
	if (
		location === undefined ||
		(exact &&
			(location.space !== origin.space ||
				location.position.x !== origin.position.x ||
				location.position.y !== origin.position.y))
	)
		return yield* Effect.fail(
			new PlacementUnavailableError({
				reason: PlacementUnavailableError.Reason.BoardFull,
			}),
		);
	const moved = yield* reviseRuntimeItemFx({
		item: {
			...item,
			location,
		},
	});
	return {
		runtime: {
			...runtime,
			items: runtime.items.map((candidate) => (candidate.id === item.id ? moved : candidate)),
		},
		events: [
			{
				type: GameEventEnumSchema.enum.ItemPlaced,
				itemId: item.id,
				itemUid: item.item.uid,
				originItemId,
				previousLocation: item.location,
				location,
			},
		] satisfies GameEventSchema.Type[],
	};
});
