import { Effect } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readLineRuleBlockersFn } from "~/production-line/fn/readLineRuleBlockersFn";

export namespace readJobRunBlockersFx {
	export interface Props {
		readonly job: JobSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export type Blocker = LineRuleBlockerSchema.Type;
}

/** Explains continuation only: new-start material supplies are not charged again. */
export const readJobRunBlockersFx = Effect.fnUntraced(function* ({
	job,
	runtime,
}: readJobRunBlockersFx.Props) {
	const { owner, line } = yield* readBoardItemLineFx({
		ownerItemId: job.ownerItemId,
		executionUid: job.executionUid,
		runtime,
	});
	if (line.available === undefined) return [];
	const gate = yield* evaluateConditionGateFx({
		definitions: owner.item,
		conditionUid: line.available,
		origin: owner.location,
		subject: owner,
		subjectItemId: owner.id,
		runtime,
	});
	return readLineRuleBlockersFn({
		conditionUid: line.available,
		gate,
	});
});
