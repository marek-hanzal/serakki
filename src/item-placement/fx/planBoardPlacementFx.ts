import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { Effect, Random } from "effect";
import { match } from "ts-pattern";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { orderGridLocationsFn } from "~/item-placement/fn/orderGridLocationsFn";
import { readBoardLocationsFn } from "~/item-placement/fn/readBoardLocationsFn";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readEmptyLocationsFn } from "~/item-placement/fn/readEmptyLocationsFn";
import { readNearestGridLocationFn } from "~/item-placement/fn/readNearestGridLocationFn";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { planSpawnPlacementFx } from "./planSpawnPlacementFx";

interface PlanBoardPlacementProps {
	readonly item: ItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly placement: PlacementSchema.Type;
	readonly quantity: PositiveIntegerSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}

const resolveBoardPlacementOriginFx = Effect.fn("resolveBoardPlacementOriginFx")(function* ({
	origin,
	placement,
	locations,
}: {
	readonly origin: BoardLocationSchema.Type;
	readonly placement: PlacementSchema.Type;
	readonly locations: readonly BoardLocationSchema.Type[];
}) {
	return yield* match(placement)
		.with(PlacementSchema.enum.Drop, () => Effect.succeed(origin.position))
		.with(PlacementSchema.enum.Random, () =>
			Random.nextIntBetween(0, locations.length, {
				halfOpen: true,
			}).pipe(Effect.map((index) => locations[index].position)),
		)
		.exhaustive();
});

/** Plans one Board spawn batch around its physical or randomized origin. */
export const planBoardPlacementFx = Effect.fn("planBoardPlacementFx")(function* ({
	item,
	origin,
	placement,
	quantity,
	runtime,
}: PlanBoardPlacementProps) {
	const geometry = yield* readBoardGeometryFx({
		runtime,
		space: origin.space,
	});
	const boardLocations = readBoardLocationsFn({
		geometry,
		space: origin.space,
	});
	const placementOrigin = yield* resolveBoardPlacementOriginFx({
		origin,
		placement,
		locations: boardLocations,
	});
	const locations =
		quantity === 1
			? boardLocations
			: orderGridLocationsFn({
					locations: boardLocations,
					origin: placementOrigin,
				});

	let emptyLocations = readEmptyLocationsFn({
		locations,
		runtime,
	});
	if (quantity === 1) {
		const nearest = readNearestGridLocationFn({
			locations: emptyLocations,
			origin: placementOrigin,
		});
		emptyLocations =
			nearest === undefined
				? []
				: [
						nearest,
					];
	}
	const spawn = yield* planSpawnPlacementFx({
		item,
		locations: emptyLocations,
		quantity,
	});

	return {
		spawn,
	} satisfies PlacementPlan;
});
