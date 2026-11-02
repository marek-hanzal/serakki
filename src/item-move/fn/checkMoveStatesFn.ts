import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { MoveStateIssueSchema } from "~/item-move/schema/MoveStateIssueSchema";

/** Validate identity, never cached Condition truth or a retained route. */
export const checkMoveStatesFn = (runtime: RuntimeSchema.Type): MoveStateIssueSchema.Type[] =>
	runtime.items.flatMap((item) =>
		item.selectedMoveUid !== undefined &&
		!item.item.moves?.some(({ uid }) => uid === item.selectedMoveUid)
			? [
					{
						type: "item:move",
						itemId: item.id,
						moveUid: item.selectedMoveUid,
						reason: "missing-profile",
					},
				]
			: [],
	);
