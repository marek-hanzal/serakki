import { Effect } from "effect";
import { ItemHeldError } from "~/game-runtime/error/ItemHeldError";
import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Direct chosen work rejects rather than skipping a mandatory leaf or waiting for release. */
export const assertItemAvailableFx = Effect.fnUntraced(function* (item: RuntimeItemSchema.Type) {
	if (!isItemAvailableFn(item))
		return yield* new ItemHeldError({
			itemId: item.id,
		});
});
