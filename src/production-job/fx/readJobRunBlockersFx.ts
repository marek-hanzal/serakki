import { Effect } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { resolveLiveJobRulesFx } from "~/production-job/fx/resolveLiveJobRulesFx";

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
	return yield* resolveLiveJobRulesFx({
		definitions: owner.item,
		available: line.available,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	});
});
