import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { ItemJobScopedError } from "~/game-runtime/error/ItemJobScopedError";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { readNearestGridLocationFn } from "~/item-placement/fn/readNearestGridLocationFn";
import { readBoardLocationsFn } from "~/item-placement/fn/readBoardLocationsFn";
import { readEmptyLocationsFn } from "~/item-placement/fn/readEmptyLocationsFn";
import { readInventoryCycleItemsFn } from "~/space/fn/readInventoryCycleItemsFn";

interface PlaceRuntimeItemProps {
	readonly itemId: IdSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly originItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}

interface PlaceRuntimeItemResult {
	readonly events: readonly GameEventSchema.Type[];
	readonly runtime: RuntimeSchema.Type;
}

const readRuntimeItemDropLocationFx = Effect.fnUntraced(function* ({
	item,
	origin,
	runtime,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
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
			itemUid: item.item.uid,
			placement: PlacementSchema.enum.Drop,
			quantity: 1,
			remainingQuantity: 1,
			reason: PlacementUnavailableError.Reason.OwnInventory,
		});
	const detachedRuntime = {
		...runtime,
		items: runtime.items.filter((candidate) => candidate.id !== item.id),
	} satisfies RuntimeSchema.Type;
	const emptyBoard = readEmptyLocationsFn({
		locations: readBoardLocationsFn({
			geometry: yield* readBoardGeometryFx({
				runtime: detachedRuntime,
				space: origin.space,
			}),
			space: origin.space,
		}),
		runtime: detachedRuntime,
	});
	const location = readNearestGridLocationFn({
		locations: emptyBoard,
		origin: origin.position,
	});
	if (location !== undefined) return location;
	const reason = PlacementUnavailableError.Reason.BoardFull;
	return yield* Effect.fail(
		new PlacementUnavailableError({
			itemUid: item.item.uid,
			placement: PlacementSchema.enum.Drop,
			quantity: 1,
			reason,
			remainingQuantity: 1,
		}),
	);
});

/**
 * Returns one existing input-buffered or reserved item through the
 * canonical drop policy and reports the exact visible placement facts.
 */
export const placeRuntimeItemFx = Effect.fnUntraced(function* ({
	itemId,
	origin,
	originItemId,
	runtime,
}: PlaceRuntimeItemProps) {
	const item = yield* readRuntimeItemByIdFx({
		itemId,
		runtime,
	});
	const previousLocation = yield* match(item.location)
		.with(
			{
				scope: "job",
				jobId: P.select(),
			},
			(jobId) =>
				Effect.fail(
					new ItemJobScopedError({
						itemId: item.id,
						jobId,
					}),
				),
		)
		.with(
			{
				scope: P.union("input", "reserved"),
			},
			(location) => Effect.succeed(location),
		)
		.otherwise(({ scope }) =>
			Effect.die(
				new Error(
					`Existing-item placement only accepts input or reserved items; ${item.id} is ${scope}.`,
				),
			),
		);
	{
		yield* assertOwnerIdleFx({
			ownerItemId: item.id,
			runtime,
		});
	}
	const location = yield* readRuntimeItemDropLocationFx({
		item,
		origin,
		runtime,
	});
	const placedItem = yield* reviseRuntimeItemFx({
		item: {
			...item,
			location,
		} satisfies BoardRuntimeItemSchema.Type,
	});
	const placedRuntime = {
		...runtime,
		items: runtime.items.map((candidate) => {
			return candidate.id === item.id ? placedItem : candidate;
		}),
	} satisfies RuntimeSchema.Type;

	return {
		events: [
			{
				type: GameEventEnumSchema.enum.ItemPlaced,
				itemId: item.id,
				itemUid: item.item.uid,
				originItemId,
				previousLocation,
				location: placedItem.location,
			},
		],
		runtime: placedRuntime,
	} satisfies PlaceRuntimeItemResult;
});
