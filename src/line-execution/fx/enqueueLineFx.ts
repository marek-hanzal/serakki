import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { enqueueLineRuntimeFx } from "~/line-execution/fx/enqueueLineRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace enqueueLineFx {
	export interface Props {
		readonly executionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
	}
}

/** Appends one explicit queue intent without implicitly starting or filling the line. */
export const enqueueLineFx = Effect.fn("enqueueLineFx")(function* ({
	executionUid,
	ownerItemId,
}: enqueueLineFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const queued = yield* enqueueLineRuntimeFx({
				executionUid,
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
