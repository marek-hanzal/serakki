import { Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { readBlockedMoveFn } from "~/item-move/fn/readBlockedMoveFn";
import type { OutcomeBlock } from "~/outcome/type/OutcomeBlock";

/** Retain only the blocked Move’s selection decision on the original Runtime, never the rejected candidate. */
export const retainBlockedMoveSelectionFx = Effect.fn("retainBlockedMoveSelectionFx")(function* ({
	runtime,
	error: failure,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly error: OutcomeBlock;
}) {
	const error = readBlockedMoveFn(failure);
	if (error === undefined) return runtime;
	const selection = error.selection;
	if (selection === undefined) return runtime;
	const source = runtime.items.find(({ id }) => id === error.itemId);
	if (
		source === undefined ||
		source.item.uid !== error.itemUid ||
		source.selectedMoveUid !== selection.previousMoveUid ||
		source.selectedMoveUid === selection.selectedMoveUid
	)
		return runtime;
	const { selectedMoveUid: _, ...unselected } = source;
	const selected = yield* reviseRuntimeItemFx({
		item:
			selection.selectedMoveUid === undefined
				? unselected
				: {
						...unselected,
						selectedMoveUid: selection.selectedMoveUid,
					},
	});
	return {
		...runtime,
		items: runtime.items.map((item) => (item.id === source.id ? selected : item)),
	} satisfies RuntimeSchema.Type;
});
