import { Equal } from "effect";
import { useCallback } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace useItemLineProgress {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
	}
}

/** Projects current work for one owner's line independently of its command receipts. */
export const useItemLineProgress = ({
	ownerItemId,
	executionUid,
	lineUid,
}: useItemLineProgress.Props) => {
	const game = useGameEngine();
	const selectorFn = useCallback(
		(runtime: RuntimeSchema.Type) => {
			const job = runtime.jobs.find(
				(job) =>
					job.ownerItemId === ownerItemId &&
					job.executionUid === executionUid &&
					job.lineUid === lineUid,
			);
			let progress: number | undefined;
			if (job !== undefined)
				progress = job.durationMs === 0 ? 1 : 1 - job.remainingMs / job.durationMs;
			return {
				progress,
				queued: runtime.jobQueue.some(
					(request) =>
						request.ownerItemId === ownerItemId &&
						request.executionUid === executionUid,
				),
			};
		},
		[
			ownerItemId,
			executionUid,
			lineUid,
		],
	);
	return useRuntimeSelector(game, selectorFn, Equal.equals);
};
