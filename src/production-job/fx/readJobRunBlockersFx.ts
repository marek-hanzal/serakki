import { Effect } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import type { ProductionLineRuleBlockerSchema } from "~/production/schema/ProductionLineRuleBlockerSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readProductionLineRuleBlockersFn } from "~/production/fn/readProductionLineRuleBlockersFn";

export namespace readJobRunBlockersFx {
	export interface Props {
		readonly job: JobSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export type Blocker = ProductionLineRuleBlockerSchema.Type;
}

/** Explains continuation only: new-start material supplies are not charged again. */
export const readJobRunBlockersFx = Effect.fnUntraced(function* ({
	job,
	runtime,
}: readJobRunBlockersFx.Props) {
	const { owner, line } = yield* readBoardItemLineFx({
		ownerItemId: job.ownerItemId,
		productionUid: job.productionUid,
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
	return readProductionLineRuleBlockersFn({
		conditionUid: line.available,
		gate,
	});
});
