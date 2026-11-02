import { Effect } from "effect";
import { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import { readBlockedMoveFn } from "~/item-move/fn/readBlockedMoveFn";
import { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";
import type { OutcomeBlock } from "~/outcome/type/OutcomeBlock";

/** Earlier successful selection/Reroll effects cannot leak through a later blocked sibling. */
export const discardChangedMoveSelectionFx = (
	error: OutcomeBlock,
	changedItemIds: readonly string[],
) =>
	Effect.sync((): OutcomeBlock => {
		const blocked = readBlockedMoveFn(error);
		if (blocked?.selection === undefined || !changedItemIds.includes(blocked.itemId))
			return error;
		const withoutSelection = new MoveBlockedError({
			itemId: blocked.itemId,
			itemUid: blocked.itemUid,
			reason: blocked.reason,
		});
		return error._tag === "MoveBlockedError"
			? withoutSelection
			: new ItemOutcomeInteractionUnavailableError({
					cause: withoutSelection,
				});
	});
