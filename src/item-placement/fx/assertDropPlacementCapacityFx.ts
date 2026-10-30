import { Effect } from "effect";

import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { readGridLocationKeyFn } from "~/item-location/fn/readGridLocationKeyFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { readBoardLocationsFn } from "~/item-placement/fn/readBoardLocationsFn";

/** Admits the complete quantity before placement consumes randomness or allocates identities. */
export const assertDropPlacementCapacityFx = Effect.fn("assertDropPlacementCapacityFx")(function* ({
	drop,
	item,
	origin,
	runtime,
}: {
	readonly drop: ResolvedOutcome.Item;
	readonly item: ItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const geometry = yield* readBoardGeometryFx({
		runtime,
		space: origin.space,
	});
	const boardSpace = origin.space;
	const occupied = new Set<string>();
	for (const { location } of readGridLocationClaimsFn({
		runtime,
	})) {
		if (
			location.scope === "board" &&
			location.space === boardSpace &&
			isSpaceCellFn({
				geometry,
				position: location.position,
			})
		) {
			occupied.add(readGridLocationKeyFn(location));
		}
	}
	const available =
		readBoardLocationsFn({
			geometry,
			space: boardSpace,
		}).length - occupied.size;
	if (available >= drop.quantity) return;

	return yield* Effect.fail(
		new PlacementUnavailableError({
			itemUid: item.uid,
			placement: drop.placement,
			quantity: drop.quantity,
			reason: PlacementUnavailableError.Reason.BoardFull,
			remainingQuantity: drop.quantity - available,
		}),
	);
});
