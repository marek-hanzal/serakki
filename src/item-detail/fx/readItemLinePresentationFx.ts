import { Effect } from "effect";
import { isMatching } from "ts-pattern";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readItemLinePresentationFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		/** Accepted Stop is addressed to this exact Job, independently of binding membership. */
		readonly jobId?: IdSchema.Type;
		/** Controls bound to the effective Default cannot submit a peer Line. */
		readonly defaultOnly?: boolean;
	}
}

/** New UI intent uses live presentation membership; accepted exact-Line commands do not. */
export const readItemLinePresentationFx = Effect.fn("readItemLinePresentationFx")(function* ({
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
		if (
			job === undefined ||
			!owner.item.lines.some((definition) => definition.uid === job.lineUid)
		)
			return false;
		if (
			!isMatching(
				{
					type: "production",
					lineUid: job.lineUid,
				},
				readItemLineUseFn({
					item: owner.item,
					executionUid,
				}),
			)
		)
			return true;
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
		definitions: owner.item,
		allow: line.show,
		veto: line.hide,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	})).active;
});
