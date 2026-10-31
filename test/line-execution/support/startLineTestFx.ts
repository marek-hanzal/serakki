import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { resolveLineStartFx } from "~/line-execution/fx/resolveLineStartFx";
import { startLineRuntimeFx } from "~/line-execution/fx/startLineRuntimeFx";
import { LineRunUnavailableError } from "~/line-execution/error/LineRunUnavailableError";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace startLineFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
	}
}

/** Test-only direct admission helper for constructing already-running scenarios. */
export const startLineFx = Effect.fn("startLineTestFx")(function* ({
	ownerItemId,
	executionUid,
}: startLineFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const hasOwnerWork =
				runtime.jobs.some((job) => job.ownerItemId === ownerItemId) ||
				(runtime.jobQueue ?? []).some((request) => request.ownerItemId === ownerItemId);
			const resolution = yield* resolveLineStartFx({
				ownerItemId,
				executionUid: executionUid,
				runtime,
			});
			if (hasOwnerWork || !resolution.ready) {
				return yield* Effect.fail(
					new LineRunUnavailableError({
						ownerItemId,
						executionUid: executionUid,
					}),
				);
			}
			const owner = yield* readRuntimeItemByIdFx({
				itemId: ownerItemId,
				runtime,
			});
			const [job, nextRuntime, itemEvents] = yield* startLineRuntimeFx({
				ownerItemId,
				executionUid: executionUid,
				runtime,
			});
			return [
				{
					type: "started",
					job,
				},
				nextRuntime,
				[
					{
						type: GameEventEnumSchema.enum.JobStarted,
						space: (yield* readItemPhysicalContextFx({
							item: owner,
							runtime,
						})).origin.space,
						itemUid: owner.item.uid,
						jobId: job.id,
						ownerItemId: job.ownerItemId,
						executionUid: job.executionUid,
					},
					...itemEvents,
				],
			] as const;
		}),
	);
});
