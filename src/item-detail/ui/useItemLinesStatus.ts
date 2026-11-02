import { useContext } from "react";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { readItemLineStatusesFn } from "~/item-detail-read/fn/readItemLineStatusesFn";

/** Work identities belong to the displayed Detail, including its retained visual handoff. */
export const useItemLinesStatus = (
	ownerItemId?: IdSchema.Type,
): readonly readItemLineStatusesFn.Status[] => {
	const detail = useContext(ItemDetailProjectionContext);
	if (detail?.target.kind !== "live" || detail.target.itemId !== ownerItemId) return [];
	return [
		...detail.lines.map((line) => ({
			executionUid: line.executionUid,
			lineUid: line.lineUid,
			state: line.work.status,
			queued: line.work.queuedCount,
			jobId: line.work.jobId,
			requestId: line.work.firstQueueRequestId,
		})),
		...detail.detachedJobs.map((job) => ({
			executionUid: job.executionUid,
			lineUid: job.lineUid,
			state: job.status,
			queued: 0,
			jobId: job.jobId,
		})),
	];
};
