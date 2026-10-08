import { assertPlacementPlanCompleteFx } from "./assertPlacementPlanCompleteFx";
import { Effect } from "effect";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";

import { planBoardPlacementFx } from "./planBoardPlacementFx";
import { assertDropPlacementCapacityFx } from "./assertDropPlacementCapacityFx";

interface PlanDropPlacementProps {
	readonly drop: ResolvedOutcome.Item;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}

/** Plans one complete all-or-nothing board drop. */
export const planDropPlacementFx = Effect.fn("planDropPlacementFx")(function* ({
	drop,
	origin,
	runtime,
}: PlanDropPlacementProps) {
	const item = yield* resolveItemFx({
		itemUid: drop.itemUid,
	});
	yield* assertDropPlacementCapacityFx({
		drop,
		item,
		origin,
		runtime,
	});
	const plan = yield* planBoardPlacementFx({
		item,
		origin,
		placement: drop.placement,
		quantity: drop.quantity,
		runtime,
	});
	return yield* assertPlacementPlanCompleteFx({
		drop,
		plan,
		quantity: drop.quantity,
		reason: PlacementUnavailableError.Reason.BoardFull,
	});
});
