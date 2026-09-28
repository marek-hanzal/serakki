import { readBoardSizeFn } from "~/game-runtime/fn/readBoardSizeFn";
import { Effect } from "effect";

import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { applyPlacementPlanFn } from "~/item-placement/fn/applyPlacementPlanFn";
import { assertPlacementPlanCompleteFx } from "~/item-placement/fx/assertPlacementPlanCompleteFx";
import { planBoardPlacementFx } from "~/item-placement/fx/planBoardPlacementFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { readGridLocationClaimAtFn } from "~/item-location/fn/readGridLocationClaimAtFn";
import { CheatItemPositionUnavailableError } from "~/game-cheat/error/CheatItemPositionUnavailableError";

const isBoardPositionFn = (
	position: {
		readonly x: number;
		readonly y: number;
	},
	size: {
		readonly width: number;
		readonly height: number;
	},
): boolean => {
	const { x, y } = position;
	if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
	return x >= 0 && y >= 0 && x < size.width && y < size.height;
};

export namespace spawnCheatItemFx {
	export interface Props {
		readonly itemUid: IdSchema.Type;
		readonly exactLocation?: BoardLocationSchema.Type;
	}
}

/** Authorizes and atomically places one ordinary item through canonical Board placement. */
export const spawnCheatItemFx = Effect.fn("spawnCheatItemFx")(function* ({
	itemUid,
	exactLocation,
}: spawnCheatItemFx.Props) {
	const config = yield* GameConfigFx;
	const item = yield* resolveItemFx({
		itemUid,
	});
	const drop = {
		type: "item" as const,
		itemUid,
		placement: PlacementSchema.enum.Drop,
		quantity: 1 as const,
	};

	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			if (!runtime.cheats.enabled) {
				return yield* Effect.fail(
					new CheatModeDisabledError({
						command: "spawn-item",
					}),
				);
			}
			const space = exactLocation?.space ?? runtime.currentSpace;
			const size = readBoardSizeFn({
				runtime,
				config,
				space,
			});
			if (exactLocation !== undefined) {
				const { x, y } = exactLocation.position;
				if (!isBoardPositionFn(exactLocation.position, size))
					return yield* Effect.fail(
						new CheatItemPositionUnavailableError({
							location: exactLocation,
							reason: "out-of-bounds",
							message: `Space ${space} position (${x}, ${y}) is outside the ${size.width} × ${size.height} Board.`,
						}),
					);
				const claim = readGridLocationClaimAtFn({
					claims: readGridLocationClaimsFn({
						runtime,
					}),
					location: exactLocation,
				});
				if (claim !== undefined)
					return yield* Effect.fail(
						new CheatItemPositionUnavailableError({
							location: exactLocation,
							reason: claim.kind === "occupant" ? "occupied" : "delivery-origin",
							message: `Space ${space} position (${x}, ${y}) is ${claim.kind === "occupant" ? "occupied" : "reserved for a delivery return"} by item ${claim.itemId}.`,
						}),
					);
			}
			const plan = yield* planBoardPlacementFx({
				item,
				origin: exactLocation ?? {
					scope: LocationScopeEnumSchema.enum.Board,
					space,
					position: {
						x: Math.floor(size.width / 2),
						y: Math.floor(size.height / 2),
					},
				},
				placement: PlacementSchema.enum.Drop,
				quantity: 1,
				runtime,
			});
			yield* assertPlacementPlanCompleteFx({
				drop,
				plan,
				quantity: 1,
				reason: PlacementUnavailableError.Reason.BoardFull,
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
