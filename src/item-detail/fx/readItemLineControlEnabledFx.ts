import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readItemLineControlEnabledFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
	}
}

/** Rechecks live Line enablement after the Detail content has admitted a command. */
export const readItemLineControlEnabledFx = Effect.fn("readItemLineControlEnabledFx")(function* ({
	ownerItemId,
	lineUid,
}: readItemLineControlEnabledFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined || owner.location.scope !== "board") return false;
	const line = readItemLineFn({
		item: owner.item,
		lineUid,
	});
	if (line === undefined) return false;
	return (yield* evaluateConditionGateFx({
		allow: line.enable,
		veto: line.disable,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	})).active;
});
