import { Effect, Option } from "effect";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { BoardItemReferenceConflictError } from "~/item-interaction/error/BoardItemReferenceConflictError";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";

/** Resolves a player reference against the caller's current transaction or publication snapshot. */
export const readBoardItemReferenceFx = Effect.fn("readBoardItemReferenceFx")(function* ({
	reference,
	runtime,
}: {
	readonly reference: BoardItemReference;
	readonly runtime: RuntimeSchema.Type;
}) {
	const candidate = runtime.items.find(({ id }) => id === reference.itemId);
	const item =
		candidate === undefined
			? undefined
			: Option.getOrUndefined(narrowBoardRuntimeItemFn(candidate));
	if (
		item === undefined ||
		item.item.uid !== reference.itemUid ||
		!isSameGridLocationFn({
			left: item.location,
			right: reference.location,
		})
	)
		return yield* Effect.fail(
			new BoardItemReferenceConflictError({
				itemId: reference.itemId,
			}),
		);
	return item;
});
