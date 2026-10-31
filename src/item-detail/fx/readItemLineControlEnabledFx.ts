import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readItemLineControlEnabledFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly jobId?: IdSchema.Type;
	}
}

/** Rechecks live Line enablement after the Detail content has admitted a command. */
export const readItemLineControlEnabledFx = Effect.fn("readItemLineControlEnabledFx")(function* ({
	ownerItemId,
	executionUid,
	jobId,
}: readItemLineControlEnabledFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined || owner.location.scope !== "board") return false;
	const job =
		jobId === undefined
			? undefined
			: runtime.jobs.find(
					(candidate) =>
						candidate.id === jobId &&
						candidate.ownerItemId === ownerItemId &&
						candidate.executionUid === executionUid,
				);
	if (jobId !== undefined && job === undefined) return false;
	const line =
		job === undefined
			? readItemLineUseFn({
					item: owner.item,
					executionUid,
				})
			: owner.item.lines.find((definition) => definition.uid === job.lineUid);
	if (line === undefined) return false;
	return (yield* evaluateConditionGateFx({
		definitions: owner.item,
		allow: line.enable,
		veto: line.disable,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	})).active;
});
