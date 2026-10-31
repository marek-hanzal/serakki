import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readEffectiveLineFn } from "~/line-execution/fn/readEffectiveLineFn";
import { readItemLineExecutionFn } from "~/line-execution/fn/readItemLineExecutionFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readItemLinePresentationFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		/** Controls bound to the effective Default cannot submit a peer Line. */
		readonly defaultOnly?: boolean;
	}
}

/** New UI intent uses live presentation membership; accepted exact-Line commands do not. */
export const readItemLinePresentationFx = Effect.fn("readItemLinePresentationFx")(function* ({
	ownerItemId,
	executionUid,
	defaultOnly = false,
}: readItemLinePresentationFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined || owner.location.scope !== "board") return false;
	const line = readItemLineExecutionFn({
		item: owner.item,
		executionUid,
	});
	if (line === undefined || line.trigger !== "manual") return false;
	if (
		(defaultOnly || owner.item.ui !== "default") &&
		readEffectiveLineFn({
			ownerItemId,
			ownerItem: owner.item,
			runtime,
		})?.uid !== executionUid
	)
		return false;
	return (yield* evaluateConditionGateFx({
		allow: line.show,
		veto: line.hide,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	})).active;
});
