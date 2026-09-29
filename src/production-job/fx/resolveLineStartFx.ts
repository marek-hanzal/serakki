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
	}

	export interface Result {
		readonly ownerItemId: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
		readonly run: LineRun.Resolution;
		readonly queue: JobQueueResolutionSchema.Type;
		readonly ready: boolean;
	}
}

/** Resolves all current state required to decide whether one explicit line start is possible. */
export const resolveLineStartFx = Effect.fn("resolveLineStartFx")(function* ({
	ownerItemId,
	lineUid,
	runtime,
	queueIndex,
}: resolveLineStartFx.Props) {
	const run = yield* resolveLineRunFx({
		ownerItemId,
		lineUid,
		runtime,
	});
	const owner = yield* readRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	const queue = yield* resolveJobQueueFx({
		queueIndex,
		runtime,
		owner,
	});
	const deliveryClaims = readLineInputDeliveryClaimsFn({
		ownerItemId,
		lineUid,
		runtime,
	});

	// Available supply may meet the minimum while expired roots still await
	// terminal settlement. Starting would strand them in a closed input slot.
	// This is a start boundary, not a reason to reject the player's queued intent.
	const hasExpiredInput = runtime.items.some(
		(item) =>
			item.location.scope === "input" &&
			item.location.ownerItemId === ownerItemId &&
			item.location.lineUid === lineUid &&
			item.schedule?.remainingDurationMs === 0,
	);

	return {
		ownerItemId,
		lineUid,
		run,
		queue,
		ready: run.ready && queue.available && deliveryClaims.length === 0 && !hasExpiredInput,
	} satisfies resolveLineStartFx.Result;
});
