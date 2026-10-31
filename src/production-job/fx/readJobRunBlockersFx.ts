import { Effect } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readBoardJobLineFx } from "~/production-job/fx/readBoardJobLineFx";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { resolveLiveJobRulesFx } from "~/production-job/fx/resolveLiveJobRulesFx";

export namespace readJobRunBlockersFx {
	export interface Props {
		readonly job: JobSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export type Blocker =
		| LineRuleBlockerSchema.Type
		| {
				readonly type: "sleeping-owner";
		  };
}

/** Explains continuation only: new-start material supplies are not charged again. */
export const readJobRunBlockersFx = Effect.fn("readJobRunBlockersFx")(function* ({
	job,
	runtime,
}: readJobRunBlockersFx.Props) {
	if (
		runtime.items.some((item) => item.id === job.ownerItemId && item.location.scope === "stack")
	)
		return [
			{
				type: "sleeping-owner",
			} satisfies readJobRunBlockersFx.Blocker,
		];
	const { line, owner } = yield* readBoardJobLineFx({
		job,
		runtime,
	});
	return yield* resolveLiveJobRulesFx({
		definitions: owner.item,
		line,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	});
});
