import { useContext } from "react";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace useItemLineProgress {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
	}
}

/** Formats the displayed work clock; command receipts never supply gameplay progress. */
export const useItemLineProgress = ({
	ownerItemId,
	executionUid,
	lineUid,
}: useItemLineProgress.Props) => {
	const detail = useContext(ItemDetailProjectionContext);
	const line =
		detail?.target.kind === "live" && detail.target.itemId === ownerItemId
			? detail.lines.find(
					(candidate) =>
						candidate.executionUid === executionUid && candidate.lineUid === lineUid,
				)
			: undefined;
	const remainingMs = line?.work.remainingMs;
	const durationMs = line?.work.durationMs;
	let progress: number | undefined;
	if (durationMs !== undefined && remainingMs !== undefined)
		progress = durationMs === 0 ? 1 : 1 - remainingMs / durationMs;
	return {
		progress,
		queued: (line?.work.queuedCount ?? 0) > 0,
	};
};
