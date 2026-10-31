import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { Effect } from "effect";
import { isLineAdmissionOpenFn } from "~/line-execution/fn/isLineAdmissionOpenFn";
import { LineRunUnavailableError } from "~/line-execution/error/LineRunUnavailableError";
import { LineTriggerEnumSchema } from "~/line-execution/schema/LineTriggerEnumSchema";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { JobQueueFullError } from "~/line-execution/error/JobQueueFullError";
import { assertLineEnqueueConditionsFx } from "~/line-execution/fx/assertLineEnqueueConditionsFx";
import { createJobIdFx } from "~/line-execution/fx/createJobIdFx";
import { resolveLineStartFx } from "~/line-execution/fx/resolveLineStartFx";
import type { JobQueueRequestSchema } from "~/line-execution/schema/JobQueueRequestSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { TerminationCauseSchema } from "~/item-terminal/schema/TerminationCauseSchema";
import { readItemLineExecutionFn } from "~/line-execution/fn/readItemLineExecutionFn";
import { LineExecutionNotFoundError } from "~/line-execution/error/LineExecutionNotFoundError";

export namespace enqueueLineRuntimeFx {
	export interface Props {
		readonly executionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly trigger?: LineTriggerEnumSchema.Type;
		readonly terminationCause?: TerminationCauseSchema.Type;
		readonly allowOccupiedTerminalSlot?: boolean;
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
	trigger = LineTriggerEnumSchema.enum.manual,
	terminationCause,
	allowOccupiedTerminalSlot = false,
}: enqueueLineRuntimeFx.Props) {
	const owner = yield* readRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	const line = readItemLineExecutionFn({
		item: owner.item,
		executionUid,
	});
	if (line === undefined)
		return yield* Effect.fail(
			new LineExecutionNotFoundError({
				itemId: owner.id,
				executionUid,
			}),
		);
	const matchesSelectedTrigger =
		line?.trigger === trigger &&
		(trigger !== LineTriggerEnumSchema.enum["item-termination"] ||
			line.terminationCause === terminationCause);
	if (
		!matchesSelectedTrigger ||
		!isLineAdmissionOpenFn({
			owner,
			executionUid,
			allowTerminalLine: trigger === LineTriggerEnumSchema.enum["item-termination"],
		})
	)
		return yield* Effect.fail(
			new LineRunUnavailableError({
				ownerItemId,
				executionUid,
			}),
		);
	const resolution = yield* resolveLineStartFx({
		ownerItemId,
		executionUid,
		runtime,
	});
	if (
		!resolution.queue.available &&
		!(
			allowOccupiedTerminalSlot &&
			trigger === LineTriggerEnumSchema.enum["item-termination"] &&
			runtime.jobs.some((job) => job.ownerItemId === ownerItemId) &&
			resolution.queue.used === resolution.queue.capacity
		)
	) {
		return yield* Effect.fail(
			new JobQueueFullError({
				ownerItemId,
				maxQueueSize: resolution.queue.capacity,
				queueSize: resolution.queue.used,
			}),
		);
	}

	yield* assertLineEnqueueConditionsFx({
		resolution,
		runtime,
	});
	const request = {
		id: yield* createJobIdFx(),
		ownerItemId,
		executionUid,
		...(terminationCause === undefined
			? {}
			: {
					terminalCause: terminationCause,
				}),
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
