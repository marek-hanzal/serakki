import type { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import { Effect, Option } from "effect";

import { narrowLineOwnerItemFn } from "~/production-job/fn/narrowLineOwnerItemFn";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readRuntimeItemPrimaryActionFx {
	export type Result =
		| {
				readonly kind: "none";
		  }
		| {
				readonly kind: "start-default-line";
				readonly productionUid: string;
				readonly canStart: boolean;
		  };

	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}
}

/** Resolves the canonical single-click interaction of one exact live item. */
export const readRuntimeItemPrimaryActionFx = Effect.fnUntraced(function* ({
	item,
	runtime,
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
		const resolution = yield* resolveLineStartFx({
			snapshot,
			ownerItemId: item.id,
			productionUid: defaultLine.uid,
			runtime,
		});
		const visibility = yield* evaluateConditionGateFx({
			definitions: item.item,
			conditionUid: defaultLine.visible,
			explain: false,
			origin: item.location,
			subject: item,
			subjectItemId: item.id,
			runtime,
		});
		const canStart = visibility.active && resolution.ready;
		return {
			kind: "start-default-line" as const,
			productionUid: defaultLine.uid,
			canStart,
		} satisfies readRuntimeItemPrimaryActionFx.Result;
	}
	return {
		kind: "none" as const,
	} satisfies readRuntimeItemPrimaryActionFx.Result;
});
