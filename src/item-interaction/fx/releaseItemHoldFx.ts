import { Effect } from "effect";

import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { releaseItemHoldRuntimeFx } from "~/item-interaction/fx/releaseItemHoldRuntimeFx";
import type { ItemHold } from "~/item-interaction/type/ItemHold";

/** Cancellation and late cleanup cannot release a successor interaction's hold. */
export const releaseItemHoldFx = Effect.fnUntraced(function* (hold: ItemHold) {
	yield* modifyRuntimeFx((runtime) =>
		releaseItemHoldRuntimeFx({
			runtime,
			...hold,
		}).pipe(
			Effect.catchTag("ItemHoldConflictError", () => Effect.succeed(runtime)),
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
