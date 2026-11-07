import { Effect } from "effect";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { JobQueueRequestSchema } from "~/production-job/schema/JobQueueRequestSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Removes intent only inside the complete successful start candidate; no stock is claimed early. */
export const startQueuedLineRuntimeFx = Effect.fnUntraced(function* ({
	request,
	runtime,
}: {
	readonly request: JobQueueRequestSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const { ownerItemId, productionUid } = request;
	const jobIds = runtime.jobs
		.filter((job) => job.ownerItemId === ownerItemId)
		.map((job) => job.id);
	if (jobIds.length > 0)
		return yield* new JobOwnerBusyError({
			ownerItemId,
			jobIds,
			requestIds: runtime.jobQueue
				.filter((entry) => entry.ownerItemId === ownerItemId)
				.map((entry) => entry.id),
		});
	const [job, started, facts] = yield* startLineRuntimeFx({
		ownerItemId,
		productionUid,
		runtime: {
			...runtime,
			jobQueue: runtime.jobQueue.filter((entry) => entry.id !== request.id),
		},
	});
	return {
		type: "started",
		job,
		facts,
		runtime: started,
	} as const;
});
