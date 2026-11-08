import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { readActionLineStartTargetFx } from "~/production-job/fx/readActionLineStartTargetFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";

export namespace startActionLineFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly ownerIdentity?: Omit<BoardItemReference, "itemId">;
	}
}

/** Starts the exact live owner's sole visible Action recipe. */
export const startActionLineFx = Effect.fnUntraced(function* ({
	ownerItemId,
	ownerIdentity,
}: startActionLineFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const line = yield* readActionLineStartTargetFx({
				ownerItemId,
				ownerIdentity,
				runtime,
			});
			const started = yield* startLineRuntimeFx({
				ownerItemId,
				productionUid: line.uid,
				runtime,
			});
			return [
				started.job,
				started.runtime,
				started.facts,
			] as const;
		}),
	);
});
