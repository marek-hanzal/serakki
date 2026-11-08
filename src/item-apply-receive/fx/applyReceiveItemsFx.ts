import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";
import { InteractionSameItemError } from "~/item-apply-receive/error/InteractionSameItemError";
import { applyReceiveItemsRuntimeFx } from "~/item-apply-receive/fx/applyReceiveItemsRuntimeFx";
import { releaseItemHoldRuntimeFx } from "~/item-interaction/fx/releaseItemHoldRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";

interface ApplyReceiveItemsProps {
	readonly itemHoldId?: IdSchema.Type;
	readonly sourceItemId: IdSchema.Type;
	readonly sourceRevision: RevisionSchema.Type;
	readonly targetItemId: IdSchema.Type;
	readonly targetRevision: RevisionSchema.Type;
}

/** Retains strict revision admission for exact engine/tool interaction commands. */
export const applyReceiveItemsFx = Effect.fn("applyReceiveItemsFx")(function* ({
	sourceItemId,
	sourceRevision,
	targetItemId,
	targetRevision,
	itemHoldId,
}: ApplyReceiveItemsProps) {
	if (sourceItemId === targetItemId)
		return yield* Effect.fail(
			new InteractionSameItemError({
				itemId: sourceItemId,
			}),
		);
	return yield* modifyRuntimeFx((currentRuntime) =>
		Effect.gen(function* () {
			const runtime = yield* releaseItemHoldRuntimeFx({
				runtime: currentRuntime,
				itemId: sourceItemId,
				holdId: itemHoldId,
			});
			const runtimeSource = yield* readRuntimeItemByIdFx({
				itemId: sourceItemId,
				runtime,
			});
			const runtimeTarget = yield* readRuntimeItemByIdFx({
				itemId: targetItemId,
				runtime,
			});
			yield* assertRevisionFx({
				actualRevision: runtimeSource.revision,
				entityId: runtimeSource.id,
				expectedRevision: sourceRevision,
			});
			yield* assertRevisionFx({
				actualRevision: runtimeTarget.revision,
				entityId: runtimeTarget.id,
				expectedRevision: targetRevision,
			});
			return yield* applyReceiveItemsRuntimeFx({
				runtime,
				source: runtimeSource,
				target: runtimeTarget,
			});
		}),
	);
});
