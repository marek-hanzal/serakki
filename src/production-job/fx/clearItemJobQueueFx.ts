import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";

export namespace clearItemJobQueueFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid?: IdSchema.Type;
		readonly requestId?: IdSchema.Type;
	}
}

/** Pending intent owns no material, so clearing it requires no return capacity or settlement. */
export const clearItemJobQueueFx = Effect.fnUntraced(function* ({
	ownerItemId,
	executionUid,
	requestId,
}: clearItemJobQueueFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const owner = yield* readRuntimeItemByIdFx({
				itemId: ownerItemId,
				runtime,
			});
			const cleared = runtime.jobQueue.filter(
				(entry) =>
					entry.ownerItemId === ownerItemId &&
					(executionUid === undefined || entry.executionUid === executionUid) &&
					(requestId === undefined || entry.id === requestId),
			);
			if (cleared.length === 0)
				return [
					cleared,
					runtime,
				] as const;
			const ids = new Set(cleared.map((entry) => entry.id));
			return [
				cleared,
				{
					...runtime,
					jobQueue: runtime.jobQueue.filter((entry) => !ids.has(entry.id)),
				},
				[
					{
						type: "job-queue:cleared",
						space: owner.location.space,
						ownerItemId,
						itemUid: owner.item.uid,
						clearedRequestCount: cleared.length,
					},
				],
			] as const;
		}),
	);
});
