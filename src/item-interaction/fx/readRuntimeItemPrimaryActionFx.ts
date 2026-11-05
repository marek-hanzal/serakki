import type { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import type { readJobQueueIndexFn } from "~/production-job/fn/readJobQueueIndexFn";
import { Effect, Option, Result } from "effect";

import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import { narrowLineOwnerItemFn } from "~/production-job/fn/narrowLineOwnerItemFn";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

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
	if (item.item.trigger === "open")
		return {
			kind: "none" as const,
		} satisfies readRuntimeItemPrimaryActionFx.Result;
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
		if (queue.available && item.location.scope === "board") {
			const resolution = yield* resolveLineStartFx({
				snapshot,
				queueIndex,
				ownerItemId: item.id,
				executionUid: defaultLine.uid,
				runtime,
			});
			const conditions = yield* Effect.result(assertLineEnqueueConditionsFx(resolution.run));
			const visibility = yield* evaluateConditionGateFx({
				definitions: item.item,
				conditionUid: defaultLine.visible,
				explain: false,
				origin: item.location,
				subject: item,
				subjectItemId: item.id,
				runtime,
			});
			canEnqueue = visibility.active && Result.isSuccess(conditions);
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
