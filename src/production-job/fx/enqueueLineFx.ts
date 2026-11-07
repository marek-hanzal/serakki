import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { enqueueLineRuntimeFx } from "~/production-job/fx/enqueueLineRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace enqueueLineFx {
	export interface Props {
		readonly productionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
	}
}

/** Appends one explicit queue intent without implicitly starting or filling the line. */
export const enqueueLineFx = Effect.fnUntraced(function* ({
	productionUid,
	ownerItemId,
}: enqueueLineFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const queued = yield* enqueueLineRuntimeFx({
				productionUid,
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
