import { Effect } from "effect";

import type { EngineFact } from "~/game-event/type/EngineFact";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { JobQueueRequestSchema } from "~/production-job/schema/JobQueueRequestSchema";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { isLineAdmissionOpenFn } from "~/production-job/fn/isLineAdmissionOpenFn";

export namespace startQueuedLineRuntimeFx {
	export interface Props {
		readonly request: JobQueueRequestSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export type Result =
		| {
				readonly type: "incomplete";
				readonly runtime: RuntimeSchema.Type;
		  }
		| {
				readonly type: "started";
				readonly facts: readonly EngineFact[];
				readonly job: JobSchema.Type;
				readonly runtime: RuntimeSchema.Type;
		  };
}

/**
 * Starts only from canonical input truth after every physical delivery has settled.
 *
 * Tick probes requests in intent order and supplies each exact identity. The request is removed
 * only inside the successful start transition. Grid autofill coverage is reported to the caller
 * but never applied here; material travels through Delivery before becoming startable.
 */
export const startQueuedLineRuntimeFx = Effect.fn("startQueuedLineRuntimeFx")(function* ({
	request,
	runtime,
}: startQueuedLineRuntimeFx.Props) {
	const { id: queueRequestId, ownerItemId, executionUid } = request;
	const jobIds = runtime.jobs
		.filter((job) => job.ownerItemId === ownerItemId)
		.map((job) => job.id);
	const requestIds = runtime.jobQueue
		.filter((request) => request.ownerItemId === ownerItemId)
		.map((request) => request.id);
	if (jobIds.length > 0) {
		return yield* Effect.fail(
			new JobOwnerBusyError({
				ownerItemId,
				jobIds,
				requestIds,
			}),
		);
	}

	const owner = yield* readRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	const selectedRequest = runtime.jobQueue.find(
		(candidate) =>
			candidate.ownerItemId === ownerItemId &&
			candidate.executionUid === executionUid &&
			candidate.materialSelected,
	);
	if (selectedRequest !== undefined && selectedRequest.id !== request.id) {
		return {
			type: "incomplete",
			runtime,
		} satisfies startQueuedLineRuntimeFx.Result;
	}
	// A sealed cohort is never topped up again. Unselected requests may collect supply.
	if (
		!request.materialSelected &&
		isLineAdmissionOpenFn({
			owner,
			executionUid,
		})
	) {
		const coverage = yield* readLineInputAutofillCoverageFx({
			executionUid,
			ownerItemId,
			runtime,
		});
		if (
			coverage.type === "incomplete" ||
			coverage.plan.entry.length > 0 ||
			[
				...coverage.plan.materialByInputIndex.values(),
			].some((input) => input.incomingClaimQuantity > 0)
		) {
			// Missing material permits delivery only while the line's other admission
			// conditions still hold. A blocked probe must not lease shared supply.
			const resolution = yield* resolveLineStartFx({
				ownerItemId,
				executionUid,
				runtime,
			});
			yield* assertLineEnqueueConditionsFx({
				resolution,
				runtime,
			});
			return {
				type: "incomplete",
				runtime,
			} satisfies startQueuedLineRuntimeFx.Result;
		}
	}

	const candidate = {
		...runtime,
		jobQueue: runtime.jobQueue.filter((request) => {
			return request.id !== queueRequestId;
		}),
	};
	const [job, startedRuntime, startFacts] = yield* startLineRuntimeFx({
		executionUid,
		ownerItemId,
		runtime: candidate,
	});
	return {
		type: "started",
		facts: startFacts,
		job,
		runtime: startedRuntime,
	} satisfies startQueuedLineRuntimeFx.Result;
});
