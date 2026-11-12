import { CheatModeFx } from "~/game-runtime/context/CheatModeFx";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { Effect } from "effect";

import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { applyPlacementPlanFn } from "~/item-placement/fn/applyPlacementPlanFn";
import { assertPlacementPlanCompleteFx } from "~/item-placement/fx/assertPlacementPlanCompleteFx";
import { planBoardPlacementFx } from "~/item-placement/fx/planBoardPlacementFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace spawnCheatItemFx {
	export interface Props {
		readonly itemUid: IdSchema.Type;
		readonly origin?: BoardLocationSchema.Type;
	}
}

/** Authorizes and atomically places one ordinary item through canonical Board placement. */
export const spawnCheatItemFx = Effect.fnUntraced(function* ({
	itemUid,
	origin,
}: spawnCheatItemFx.Props) {
	const item = yield* resolveItemFx({
		itemUid,
	});

	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			if (!(yield* yield* CheatModeFx)) return yield* new CheatModeDisabledError();
			const space = origin?.space ?? runtime.currentSpace;
			const geometry = yield* readBoardGeometryFx({
				runtime,
				space,
			});
			const plan = yield* planBoardPlacementFx({
				item,
				origin: origin ?? {
					space,
					position: {
						x: Math.floor(geometry.width / 2),
						y: Math.floor(geometry.height / 2),
					},
				},
				placement: PlacementSchema.enum.Drop,
				quantity: 1,
				runtime,
			});
			yield* assertPlacementPlanCompleteFx({
				plan,
				quantity: 1,
			});
			const nextRuntime = applyPlacementPlanFn({
				plan,
				runtime,
			});
			return [
				plan,
				nextRuntime,
			] as const;
		}),
	);
});
