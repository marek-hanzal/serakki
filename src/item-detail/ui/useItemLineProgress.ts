import { useContext } from "react";
import { isMatching } from "ts-pattern";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace useItemLineProgress {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
	}
}

/** Formats the displayed work clock; command receipts never supply gameplay progress. */
export const useItemLineProgress = ({ ownerItemId, productionUid }: useItemLineProgress.Props) => {
	const detail = useContext(ItemDetailProjectionContext);
	const line = isMatching(
		{
			target: {
				kind: "live",
				itemId: ownerItemId,
			},
		},
		detail,
	)
		? detail.lines.find((candidate) => candidate.productionUid === productionUid)
		: undefined;
	const remainingMs = line?.work.remainingMs;
	const durationMs = line?.work.durationMs;
	let progress: number | undefined;
	if (durationMs !== undefined && remainingMs !== undefined)
		progress = durationMs === 0 ? 1 : 1 - remainingMs / durationMs;
	return {
		progress,
	};
};
