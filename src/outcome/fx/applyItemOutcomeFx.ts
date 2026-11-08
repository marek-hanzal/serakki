import { resolveDropPlacementFx } from "./resolveDropPlacementFx";
import { Effect } from "effect";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { applyPlacementPlanFn } from "~/item-placement/fn/applyPlacementPlanFn";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { planDropPlacementFx } from "~/item-placement/fx/planDropPlacementFx";
import { assertDropPlacementCapacityFx } from "~/item-placement/fx/assertDropPlacementCapacityFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";

export namespace applyItemOutcomeFx {
	export interface Props {
		readonly drop: ResolvedOutcome.Item;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Item settlement requires capacity for the complete authored quantity. */
export const applyItemOutcomeFx = Effect.fnUntraced(function* ({
	drop,
	origin,
	runtime,
}: applyItemOutcomeFx.Props) {
	// Conditions retain the owner's origin; only placement uses the addressed Board.
	const usesRandomBoardPlacement = drop.placement === PlacementSchema.enum.Random;
	const destination = yield* resolveDropPlacementFx({
		destination: drop.target ?? drop.destination,
		origin,
		placement: drop.placement,
		runtime,
	});
	const placementOrigin = destination.origin;
	const destinationRuntime = destination.runtime;
	let draft = destinationRuntime;
	const results: PlacementPlan[] = [];
	let quantity = drop.quantity;
	if (usesRandomBoardPlacement) {
		const item = yield* resolveItemFx({
			itemUid: drop.itemUid,
		});
		// Bound individual random origins by canonical Board capacity before any draws or IDs.
		yield* assertDropPlacementCapacityFx({
			drop,
			item,
			origin: placementOrigin,
			runtime: destinationRuntime,
		});
	}
	const resolvedDrop = usesRandomBoardPlacement
		? {
				...drop,
				quantity: 1,
			}
		: drop;
	while (quantity > 0) {
		const planned = yield* planDropPlacementFx({
			drop: resolvedDrop,
			origin: placementOrigin,
			runtime: draft,
		});
		draft = applyPlacementPlanFn({
			plan: planned,
			runtime: draft,
		});
		results.push(planned);
		quantity -= resolvedDrop.quantity;
	}

	const plan = {
		spawn: results.flatMap(({ spawn }) => spawn),
	} satisfies PlacementPlan;
	return [
		plan,
		draft,
		destination.facts,
	] as const;
});
