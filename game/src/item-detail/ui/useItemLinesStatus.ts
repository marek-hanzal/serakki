import { useContext } from "react";
import { isMatching } from "ts-pattern";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

/** Work identities belong to the displayed Detail, including its retained visual handoff. */
export const useItemLinesStatus = (
	ownerItemId: RuntimeIdSchema.Type,
): readonly GameViewSchema.DetailLine[] => {
	const detail = useContext(ItemDetailProjectionContext);
	return isMatching(
		{
			target: {
				kind: "live",
				itemId: ownerItemId,
			},
		},
		detail,
	)
		? detail.lines
		: [];
};
