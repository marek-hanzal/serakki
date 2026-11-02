import { Effect } from "effect";

import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";
import { readBoardItemReferenceFx } from "~/item-interaction/fx/readBoardItemReferenceFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";

/** Acquires movement control without relocating, revising or freezing the item. */
export const holdItemMovementFx = Effect.fn("holdItemMovementFx")(function* ({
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
			if (item === undefined || item.location.space !== runtime.currentSpace)
				return [
					null,
					runtime,
				] as const;
			if (item.movementHoldId !== undefined)
				return [
					null,
					runtime,
				] as const;
			const hold = {
				itemId,
				holdId: `movement-hold:${yield* (yield* RuntimeIdentityFx)}`,
			} satisfies ItemMovementHold;
			return [
				hold,
				{
					...runtime,
					items: runtime.items.map((candidate) =>
						candidate.id === itemId
							? {
									...candidate,
									movementHoldId: hold.holdId,
								}
							: candidate,
					),
				},
			] as const;
		}),
	);
});
