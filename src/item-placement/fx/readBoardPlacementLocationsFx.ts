import { Effect, Random } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { readBoardLocationsFn } from "~/item-placement/fn/readBoardLocationsFn";
import { readEmptyLocationsFn } from "~/item-placement/fn/readEmptyLocationsFn";
import { readNearestGridLocationFn } from "~/item-placement/fn/readNearestGridLocationFn";
import { orderGridLocationsFn } from "~/item-placement/fn/orderGridLocationsFn";

export namespace readBoardPlacementLocationsFx {
	export interface Props {
		readonly origin: BoardLocationSchema.Type;
		readonly placement: PlacementSchema.Type;
		readonly quantity: PositiveIntegerSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Random chooses a usable origin, including occupied cells, then uses ordinary nearest-empty placement. */
export const readBoardPlacementLocationsFx = Effect.fnUntraced(function* ({
	origin,
	placement,
	quantity,
	runtime,
}: readBoardPlacementLocationsFx.Props) {
	const board = readBoardLocationsFn({
		geometry: yield* readBoardGeometryFx({
			runtime,
			space: origin.space,
		}),
		space: origin.space,
	});
	let position = origin.position;
	if (placement === "random") {
		const index =
			board.length === 1
				? 0
				: yield* Random.nextIntBetween(0, board.length, {
						halfOpen: true,
					});
		position = board[index].position;
	}
	const available = readEmptyLocationsFn({
		locations:
			quantity === 1
				? board
				: orderGridLocationsFn({
						locations: board,
						origin: position,
					}),
		runtime,
	});
	if (quantity !== 1) return available;
	const nearest = readNearestGridLocationFn({
		locations: available,
		origin: position,
	});
	return nearest === undefined
		? []
		: [
				nearest,
			];
});
