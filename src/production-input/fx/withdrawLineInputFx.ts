import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { LineInputEmptyError } from "~/production-input/error/LineInputEmptyError";
import { filterInputSlotItemsFn } from "~/production-input/fn/filterInputSlotItemsFn";
import { readItemMaterialInputFx } from "~/production-input/fx/readItemMaterialInputFx";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { returnBufferedLineItemsFx } from "./returnBufferedLineItemsFx";

export namespace withdrawLineInputFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly inputIndex: NonNegativeIntegerSchema.Type;
		readonly amount?: "one" | "all";
	}

	export interface Result {
		readonly withdrawnItemCount: number;
	}
}

/** Returns buffered material and cancels pending work that would refill its line. */
export const withdrawLineInputFx = Effect.fn("withdrawLineInputFx")(function* ({
	ownerItemId,
	executionUid,
	inputIndex,
	amount = "all",
}: withdrawLineInputFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const { owner } = yield* readBoardItemLineFx({
				ownerItemId,
				executionUid,
				runtime,
			});
			yield* readItemMaterialInputFx({
				inputIndex,
				item: owner.item,
				executionUid,
				ownerItemId,
			});
			const bufferedItems = filterInputSlotItemsFn({
				inputIndex,
				items: runtime.items,
				executionUid,
				ownerItemId,
			});
			if (bufferedItems.length === 0) {
				return yield* Effect.fail(
					new LineInputEmptyError({
						ownerItemId,
						executionUid,
						inputIndex,
					}),
				);
			}

			const first = bufferedItems[0];

			const returned = yield* returnBufferedLineItemsFx({
				items:
					amount === "one"
						? [
								first,
							]
						: bufferedItems,
				owner,
				runtime,
			});
			const remainingRequests = runtime.jobQueue.filter(
				(request) =>
					request.ownerItemId !== ownerItemId || request.executionUid !== executionUid,
			);
			const clearedRequestCount = runtime.jobQueue.length - remainingRequests.length;
			// Targeted Autofill owns pending deliveries without creating queue intent.
			const nextRuntime = yield* reconcileOutboundDeliveriesRuntimeFx({
				returnExecutionUidsByOwnerItemId: new Map([
					[
						ownerItemId,
						new Set([
							executionUid,
						]),
					],
				]),
				runtime: {
					...returned.runtime,
					jobQueue: remainingRequests,
				},
			});

			return [
				{
					withdrawnItemCount: returned.withdrawnItemCount,
				} satisfies withdrawLineInputFx.Result,
				nextRuntime,
				[
					...returned.events,
					...(clearedRequestCount === 0
						? []
						: [
								{
									type: "job-queue:cleared" as const,
									space: owner.location.space,
									ownerItemId,
									itemUid: owner.item.uid,
									clearedRequestCount,
								},
							]),
				],
			] as const;
		}),
	);
});
