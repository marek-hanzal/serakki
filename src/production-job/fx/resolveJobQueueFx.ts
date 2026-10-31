import type { readJobQueueIndexFn } from "~/production-job/fn/readJobQueueIndexFn";
import { Effect } from "effect";
import type { JobQueueResolutionSchema } from "~/production-job/schema/JobQueueResolutionSchema";
import { readItemQueueSizeFn } from "~/production-job/fn/readItemQueueSizeFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
export namespace resolveJobQueueFx {
	export interface Props {
		runtime: RuntimeSchema.Type;
		owner: RuntimeItemSchema.Type;
		/** Optional work index prepared from this exact runtime for a multi-owner read. */
		readonly queueIndex?: readJobQueueIndexFn.Output;
	}
}
export const resolveJobQueueFx = Effect.fn("resolveJobQueueFx")(function* ({
	runtime,
	owner,
	queueIndex,
}: resolveJobQueueFx.Props) {
	const capacity = readItemQueueSizeFn({
		item: owner.item,
	});
	if (capacity === undefined)
		return yield* Effect.die(
			new Error(
				`Runtime item ${owner.id} owns a line but does not define job queue capacity.`,
			),
		);
	const { jobs, requests } = queueIndex?.get(owner.id) ?? {
		jobs: runtime.jobs.filter((job) => job.ownerItemId === owner.id),
		requests: runtime.jobQueue.filter((request) => request.ownerItemId === owner.id),
	};
	const used = jobs.length + requests.length;
	return {
		jobs,
		requests,
		used,
		capacity,
		available: used < capacity,
	} satisfies JobQueueResolutionSchema.Type;
});
