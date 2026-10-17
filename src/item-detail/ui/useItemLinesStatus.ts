import { Equal, Exit } from "effect";
import { useCallback } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import { readItemLineStatusesFn } from "~/item-detail-read/fn/readItemLineStatusesFn";

/** Projects exact-line work from the latest committed runtime without delaying its identities. */
export const useItemLinesStatus = (ownerItemId?: IdSchema.Type) => {
	const game = useGameEngine();
	const selectorFn = useCallback(
		(runtime: RuntimeSchema.Type) => {
			if (ownerItemId === undefined) return [];
			const result = game.readFn(
				readItemDetailQueueFx({
					itemId: ownerItemId,
					runtime,
				}),
			);
			if (Exit.isFailure(result)) throw result.cause;
			return readItemLineStatusesFn(result.value);
		},
		[
			game,
			ownerItemId,
		],
	);
	return useRuntimeSelector(game, selectorFn, Equal.equals);
};
