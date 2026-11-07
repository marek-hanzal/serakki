import { Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { BoardItemReferenceConflictError } from "~/item-interaction/error/BoardItemReferenceConflictError";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";

/** Resolves a player reference against the caller's current transaction or publication snapshot. */
export const readBoardItemReferenceFx = Effect.fnUntraced(function* ({
	reference,
	runtime,
}: {
	readonly reference: BoardItemReference;
	readonly runtime: RuntimeSchema.Type;
}) {
	const item = runtime.items.find(({ id }) => id === reference.itemId);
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
