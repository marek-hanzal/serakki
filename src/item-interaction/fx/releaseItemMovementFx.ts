import { Effect } from "effect";

import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { releaseItemMovementHoldRuntimeFx } from "~/item-interaction/fx/releaseItemMovementHoldRuntimeFx";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";

/** Cancellation and late cleanup cannot release a successor interaction's hold. */
export const releaseItemMovementFx = Effect.fn("releaseItemMovementFx")(function* (
	hold: ItemMovementHold,
) {
	yield* modifyRuntimeFx((runtime) =>
		releaseItemMovementHoldRuntimeFx({
			runtime,
			...hold,
		}).pipe(
			Effect.catchTag("ItemMovementHoldConflictError", () => Effect.succeed(runtime)),
			Effect.map(
				(next) =>
					[
						undefined,
						next,
					] as const,
			),
		),
	);
});
