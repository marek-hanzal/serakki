import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import { Effect } from "effect";

import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { ItemHold } from "~/item-interaction/type/ItemHold";
import { readBoardItemReferenceFx } from "~/item-interaction/fx/readBoardItemReferenceFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";

/** Acquires exact action ownership without relocating or revising the item. */
export const holdItemFx = Effect.fnUntraced(function* ({
	itemId,
	itemUid,
	location,
}: BoardItemReference) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const item = yield* readBoardItemReferenceFx({
				reference: {
					itemId,
					itemUid,
					location,
				},
				runtime,
			}).pipe(
				Effect.catchTag("BoardItemReferenceConflictError", () => Effect.succeed(undefined)),
			);
			if (item === undefined)
				return [
					null,
					runtime,
				] as const;
			if (!isItemAvailableFn(item))
				return [
					null,
					runtime,
				] as const;
			const hold = {
				itemId,
				holdId: `item-hold:${yield* (yield* RuntimeIdentityFx)}`,
			} satisfies ItemHold;
			return [
				hold,
				{
					...runtime,
					items: runtime.items.map((candidate) =>
						candidate.id === itemId
							? {
									...candidate,
									itemHoldId: hold.holdId,
								}
							: candidate,
					),
				},
			] as const;
		}),
	);
});
