import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readItemLinePresentationFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		/** Stop addresses the exact active Job of this Production. */
		readonly jobId?: IdSchema.Type;
		/** Controls bound to the effective Default cannot submit a peer Line. */
		readonly defaultOnly?: boolean;
	}
}

/** Presentation admits only the displayed Production and its exact active Job. */
export const readItemLinePresentationFx = Effect.fnUntraced(function* ({
	ownerItemId,
	executionUid,
	jobId,
	defaultOnly = false,
}: readItemLinePresentationFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined || owner.location.scope !== "board") return false;
	if (owner.item.ui === "detail" || owner.item.ui === "reaction") return false;
	if (jobId !== undefined) {
		if (owner.item.ui !== "production" || defaultOnly) return false;
		const job = runtime.jobs.find(
			(candidate) =>
				candidate.id === jobId &&
				candidate.ownerItemId === ownerItemId &&
				candidate.executionUid === executionUid,
		);
		if (job === undefined) return false;
	}
	const line = readItemLineUseFn({
		item: owner.item,
		executionUid,
	});
	if (line === undefined || line.trigger !== "manual") return false;
	if (
		(defaultOnly || owner.item.ui !== "production") &&
		readEffectiveLineFn({
			ownerItemId,
			ownerItem: owner.item,
			runtime,
		})?.uid !== executionUid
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
