import { Effect, Option } from "effect";

import { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Asserts Board ownership after an exact item has already been resolved. */
export const assertBoardRuntimeItemFx = Effect.fnUntraced(function* (
	runtimeItem: RuntimeItemSchema.Type,
) {
	const boardItem = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeItem));
	if (boardItem !== undefined) return boardItem;
	return yield* Effect.fail(
		new ItemNotOnBoardError({
			itemId: runtimeItem.id,
			location: runtimeItem.location,
		}),
	);
});
