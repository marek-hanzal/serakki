import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { readDefaultLineStartTargetFx } from "~/production-job/fx/readDefaultLineStartTargetFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";

export namespace startDefaultLineFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly ownerIdentity?: Omit<BoardItemReference, "itemId">;
	}
}

/** Starts the exact live owner's visible effective Default without changing its selection. */
export const startDefaultLineFx = Effect.fnUntraced(function* ({
	ownerItemId,
	ownerIdentity,
}: startDefaultLineFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const line = yield* readDefaultLineStartTargetFx({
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
