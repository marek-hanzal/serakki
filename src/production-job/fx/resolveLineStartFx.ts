import type { createLineAdmissionSnapshotFx } from "~/production-line/fx/createLineAdmissionSnapshotFx";
import { isExpiredLineInputFn } from "~/production-input/fn/isExpiredLineInputFn";
import type { readJobQueueIndexFn } from "~/production-job/fn/readJobQueueIndexFn";
import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import type { JobQueueResolutionSchema } from "~/production-job/schema/JobQueueResolutionSchema";
import type { LineRun } from "~/production-line/type/LineRun";
import { resolveLineRunFx } from "~/production-line/fx/resolveLineRunFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace resolveLineStartFx {
	export interface Props {
		ownerItemId: IdSchema.Type;
		lineUid: IdSchema.Type;
		runtime: RuntimeSchema.Type;
		readonly queueIndex?: readJobQueueIndexFn.Output;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}

	export interface Result {
		readonly ownerItemId: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
		readonly run: LineRun.Resolution;
		readonly queue: JobQueueResolutionSchema.Type;
		readonly ready: boolean;
		readonly hasPendingDeliveries: boolean;
		readonly hasExpiredInput: boolean;
	}
}

/** Resolves all current state required to decide whether one explicit line start is possible. */
export const resolveLineStartFx = Effect.fn("resolveLineStartFx")(function* ({
	ownerItemId,
	lineUid,
	runtime,
	queueIndex,
	snapshot,
}: resolveLineStartFx.Props) {
	const run = yield* resolveLineRunFx({
		snapshot,
		ownerItemId,
		lineUid,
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
					lineUid,
					runtime,
				})
			: yield* snapshot.readClaimsFx({
					ownerItemId,
					lineUid,
					runtime,
				});

	// Available supply may meet the minimum while expired roots still await
	// terminal settlement. Starting would strand them in a closed input slot.
	// This is a start boundary, not a reason to reject the player's queued intent.
	const hasExpiredInput =
		snapshot === undefined
			? runtime.items.some(
					(item) =>
						isExpiredLineInputFn(item) &&
						item.location.ownerItemId === ownerItemId &&
						item.location.lineUid === lineUid,
				)
			: yield* snapshot.hasExpiredInputFx({
					ownerItemId,
					lineUid,
					runtime,
				});

	return {
		ownerItemId,
		lineUid,
		run,
		queue,
		hasPendingDeliveries: deliveryClaims.length > 0,
		hasExpiredInput,
		ready: run.ready && queue.available && deliveryClaims.length === 0 && !hasExpiredInput,
	} satisfies resolveLineStartFx.Result;
});
