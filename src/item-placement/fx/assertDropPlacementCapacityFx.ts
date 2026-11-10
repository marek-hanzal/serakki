import { Effect } from "effect";

import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { readGridLocationKeyFn } from "~/item-location/fn/readGridLocationKeyFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { readBoardLocationsFn } from "~/item-placement/fn/readBoardLocationsFn";

/** Admits the complete quantity before placement consumes randomness or allocates identities. */
export const assertDropPlacementCapacityFx = Effect.fnUntraced(function* ({
	quantity,
	origin,
	runtime,
}: {
	readonly quantity: PositiveIntegerSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const geometry = yield* readBoardGeometryFx({
		runtime,
		space: origin.space,
	});
	const boardSpace = origin.space;
	const occupied = new Set<string>();
	for (const { location } of runtime.items) {
		if (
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
	if (available >= quantity) return;

	return yield* Effect.fail(
		new PlacementUnavailableError({
			reason: PlacementUnavailableError.Reason.BoardFull,
		}),
	);
});
