import { assertPlacementPlanCompleteFx } from "./assertPlacementPlanCompleteFx";
import { Effect } from "effect";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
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
export const planDropPlacementFx = Effect.fnUntraced(function* ({
	drop,
	origin,
	runtime,
}: PlanDropPlacementProps) {
	const item = yield* resolveItemFx({
		itemUid: drop.itemUid,
	});
	yield* assertDropPlacementCapacityFx({
		quantity: drop.quantity,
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
		plan,
		quantity: drop.quantity,
	});
});
