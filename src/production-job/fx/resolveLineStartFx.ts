import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import type { readJobQueueIndexFn } from "~/production-job/fn/readJobQueueIndexFn";
import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import type { JobQueueResolutionSchema } from "~/production-job/schema/JobQueueResolutionSchema";
import type { LineRun } from "~/production-job/type/LineRun";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace resolveLineStartFx {
	export interface Props {
		ownerItemId: IdSchema.Type;
		executionUid: IdSchema.Type;
		runtime: RuntimeSchema.Type;
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionOrigin?: BoardLocationSchema.Type;
		readonly conditionSubject?: RuntimeItemSchema.Type;
		readonly explain?: boolean;
		readonly queueIndex?: readJobQueueIndexFn.Output;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}

	export interface Result {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly run: LineRun.Resolution;
		readonly queue: JobQueueResolutionSchema.Type;
		readonly ready: boolean;
		readonly hasPendingDeliveries: boolean;
	}
}

/** Resolves all current state required to decide whether one explicit line start is possible. */
export const resolveLineStartFx = Effect.fnUntraced(function* ({
	ownerItemId,
	executionUid,
	runtime,
	queueIndex,
	snapshot,
	conditionRuntime,
	conditionOrigin,
	conditionSubject,
	explain = false,
}: resolveLineStartFx.Props) {
	const run = yield* resolveLineRunFx({
		conditionRuntime,
		conditionOrigin,
		conditionSubject,
		explain,
		snapshot,
		ownerItemId,
		executionUid,
		runtime,
	});
	const owner = yield* snapshot === undefined
		? readRuntimeItemByIdFx({
				itemId: ownerItemId,
				runtime,
			})
		: snapshot.readItemFx({
				itemId: ownerItemId,
				runtime,
			});
	const queue = yield* resolveJobQueueFx({
		queueIndex,
		runtime,
		owner,
	});
	const deliveryClaims =
		snapshot === undefined
			? readLineInputDeliveryClaimsFn({
					ownerItemId,
					executionUid,
					runtime,
				})
			: yield* snapshot.readClaimsFx({
					ownerItemId,
					executionUid,
					runtime,
				});

	return {
		ownerItemId,
		executionUid,
		run,
		queue,
		hasPendingDeliveries: deliveryClaims.length > 0,
		ready: run.ready && queue.available && deliveryClaims.length === 0,
	} satisfies resolveLineStartFx.Result;
});
