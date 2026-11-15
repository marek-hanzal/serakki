import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readActionLineFn } from "~/production/fn/readActionLineFn";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace readItemLinePresentationFx {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
		/** Stop addresses the exact active Job of this Production. */
		readonly jobId?: RuntimeIdSchema.Type;
	}
}

/** Presentation admits only the displayed Production and its exact active Job. */
export const readItemLinePresentationFx = Effect.fnUntraced(function* ({
	ownerItemId,
	productionUid,
	jobId,
}: readItemLinePresentationFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined) return false;
	if (owner.item.ui === "detail") return false;
	if (jobId !== undefined) {
		if (owner.item.ui !== "production") return false;
		const job = runtime.jobs.find(
			(candidate) =>
				candidate.id === jobId &&
				candidate.ownerItemId === ownerItemId &&
				candidate.productionUid === productionUid,
		);
		if (job === undefined) return false;
	}
	const line = readProductionLineFn({
		item: owner.item,
		productionUid,
	});
	if (line === undefined) return false;
	if (
		owner.item.ui === "action" &&
		readActionLineFn({
			item: owner.item,
		})?.uid !== productionUid
	)
		return false;
	return (yield* evaluateConditionGateFx({
		explain: false,
		definitions: owner.item,
		conditionUid: line.visible,

		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	})).active;
});
