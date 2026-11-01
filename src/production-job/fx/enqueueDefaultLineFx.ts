import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { enqueueLineRuntimeFx } from "~/production-job/fx/enqueueLineRuntimeFx";
import { readDefaultLineQueueTargetFx } from "~/production-job/fx/readDefaultLineQueueTargetFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";

export namespace enqueueDefaultLineFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly ownerRevision?: RevisionSchema.Type;
	}
}

/** Appends one intent for the exact live owner's current effective default line. */
export const enqueueDefaultLineFx = Effect.fn("enqueueDefaultLineFx")(function* ({
	ownerItemId,
	ownerRevision,
}: enqueueDefaultLineFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const line = yield* readDefaultLineQueueTargetFx({
				ownerItemId,
				ownerRevision,
				runtime,
			});
			const queued = yield* enqueueLineRuntimeFx({
				executionUid: line.uid,
				ownerItemId,
				runtime,
			});
			return [
				queued.request,
				queued.runtime,
				queued.events,
			] as const;
		}),
	);
});
