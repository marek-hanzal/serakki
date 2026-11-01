import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { Effect } from "effect";
import { isLineAdmissionOpenFn } from "~/production-job/fn/isLineAdmissionOpenFn";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { JobQueueFullError } from "~/production-job/error/JobQueueFullError";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { createJobIdFx } from "~/production-job/fx/createJobIdFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import type { JobQueueRequestSchema } from "~/production-job/schema/JobQueueRequestSchema";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";

export namespace enqueueLineRuntimeFx {
	export interface Props {
		readonly executionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		/** Outer Outcome facts stay pinned while queue and input admission read the current draft. */
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionOrigin?: BoardLocationSchema.Type;
		readonly conditionSubject?: RuntimeItemSchema.Type;
	}

	export interface Result {
		readonly events: readonly GameEventSchema.Type[];
		readonly request: JobQueueRequestSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/**
 * Appends one explicit line intent without starting, filling, or reserving inputs.
 *
 * Missing concrete material is queueable. Owner, line, rules, non-material inputs, outcome limits,
 * and queue capacity remain authoritative hard admission boundaries.
 */
export const enqueueLineRuntimeFx = Effect.fn("enqueueLineRuntimeFx")(function* ({
	executionUid,
	ownerItemId,
	runtime,
	conditionRuntime,
	conditionOrigin,
	conditionSubject,
}: enqueueLineRuntimeFx.Props) {
	const owner = yield* readBoardRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	const line = readItemLineUseFn({
		item: owner.item,
		executionUid,
	});
	if (line === undefined)
		return yield* Effect.fail(
			new ItemLineUseNotFoundError({
				itemId: owner.id,
				executionUid,
			}),
		);
	if (
		line.type !== "production" ||
		!isLineAdmissionOpenFn({
			owner,
			executionUid,
		})
	)
		return yield* Effect.fail(
			new LineRunUnavailableError({
				ownerItemId,
				executionUid,
			}),
		);
	const resolution = yield* resolveLineStartFx({
		conditionRuntime,
		conditionOrigin,
		conditionSubject,
		ownerItemId,
		executionUid,
		runtime,
	});
	if (!resolution.queue.available)
		return yield* Effect.fail(
			new JobQueueFullError({
				ownerItemId,
				maxQueueSize: resolution.queue.capacity,
				queueSize: resolution.queue.used,
			}),
		);

	yield* assertLineEnqueueConditionsFx({
		resolution,
	});
	const request = {
		id: yield* createJobIdFx(),
		ownerItemId,
		executionUid,
	} satisfies JobQueueRequestSchema.Type;

	return {
		events: [
			{
				type: "job:queued",
				space: (yield* readItemPhysicalContextFx({
					item: owner,
					runtime,
				})).origin.space,
				requestId: request.id,
				ownerItemId,
				itemUid: owner.item.uid,
				executionUid,
			},
		],
		request,
		runtime: {
			...runtime,
			jobQueue: [
				...runtime.jobQueue,
				request,
			],
		},
	} satisfies enqueueLineRuntimeFx.Result;
});
