import type { createLineAdmissionSnapshotFx } from "~/line-execution/fx/createLineAdmissionSnapshotFx";
import type { readJobQueueIndexFn } from "~/line-execution/fn/readJobQueueIndexFn";
import { Effect, Option, Result } from "effect";

import { resolveJobQueueFx } from "~/line-execution/fx/resolveJobQueueFx";
import { narrowLineOwnerItemFn } from "~/line-execution/fn/narrowLineOwnerItemFn";
import { readEffectiveLineFn } from "~/line-execution/fn/readEffectiveLineFn";
import { isLineAdmissionOpenFn } from "~/line-execution/fn/isLineAdmissionOpenFn";
import { resolveLineStartFx } from "~/line-execution/fx/resolveLineStartFx";
import { assertLineEnqueueConditionsFx } from "~/line-execution/fx/assertLineEnqueueConditionsFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace readRuntimeItemPrimaryActionFx {
	export type Result =
		| {
				readonly kind: "none";
		  }
		| {
				readonly kind: "enqueue-default-line";
				readonly executionUid: string;
				readonly canEnqueue: boolean;
				readonly queue: {
					readonly available: boolean;
					readonly capacity: number;
					readonly used: number;
				};
		  };

	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly queueIndex?: readJobQueueIndexFn.Output;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}
}

/** Resolves the canonical single-click interaction of one exact live item. */
export const readRuntimeItemPrimaryActionFx = Effect.fnUntraced(function* ({
	item,
	runtime,
	queueIndex,
	snapshot,
}: readRuntimeItemPrimaryActionFx.Props) {
	const lineOwnerItem = Option.getOrUndefined(narrowLineOwnerItemFn(item.item));
	if (lineOwnerItem === undefined) {
		return {
			kind: "none" as const,
		} satisfies readRuntimeItemPrimaryActionFx.Result;
	}
	const defaultLine = readEffectiveLineFn({
		ownerItemId: item.id,
		ownerItem: lineOwnerItem,
		runtime,
	});
	if (defaultLine !== undefined) {
		const queue = yield* resolveJobQueueFx({
			queueIndex,
			owner: item,
			runtime,
		});
		let canEnqueue = false;
		if (
			queue.available &&
			isLineAdmissionOpenFn({
				owner: item,
				executionUid: defaultLine.uid,
			})
		) {
			const resolution = yield* resolveLineStartFx({
				snapshot,
				queueIndex,
				ownerItemId: item.id,
				executionUid: defaultLine.uid,
				runtime,
			});
			const conditions = yield* Effect.result(
				assertLineEnqueueConditionsFx({
					snapshot,
					resolution,
					runtime,
				}),
			);
			canEnqueue = resolution.run.show && Result.isSuccess(conditions);
		}
		return {
			kind: "enqueue-default-line" as const,
			executionUid: defaultLine.uid,
			canEnqueue,
			queue: {
				available: queue.available,
				capacity: queue.capacity,
				used: queue.used,
			},
		} satisfies readRuntimeItemPrimaryActionFx.Result;
	}
	return {
		kind: "none" as const,
	} satisfies readRuntimeItemPrimaryActionFx.Result;
});
