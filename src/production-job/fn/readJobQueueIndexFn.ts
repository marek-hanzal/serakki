import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { JobQueueResolutionSchema } from "~/production-job/schema/JobQueueResolutionSchema";

export namespace readJobQueueIndexFn {
	export type Work = Pick<JobQueueResolutionSchema.Type, "jobs" | "requests">;
	export type Output = ReadonlyMap<IdSchema.Type, Work>;
}

/** Groups selected owners' work for one immutable read pass, including empty queues. */
export const readJobQueueIndexFn = ({
	runtime,
	ownerItemIds,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly ownerItemIds: readonly IdSchema.Type[];
}): readJobQueueIndexFn.Output => {
	const index = new Map<IdSchema.Type, readJobQueueIndexFn.Work>();
	for (const ownerItemId of ownerItemIds) {
		index.set(ownerItemId, {
			jobs: [],
			requests: [],
		});
	}
	for (const job of runtime.jobs) index.get(job.ownerItemId)?.jobs.push(job);
	for (const request of runtime.jobQueue) index.get(request.ownerItemId)?.requests.push(request);
	return index;
};
