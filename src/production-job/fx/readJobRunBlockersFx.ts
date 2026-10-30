import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readBoardItemLineFx } from "~/production-line/fx/readBoardItemLineFx";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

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
		  }
		| {
				readonly type: "expired-material";
				readonly itemId: IdSchema.Type;
		  };
}

/** Explains continuation only: committed Units and new-start supplies are not charged again. */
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
	const expired = runtime.items.filter(
		(item) =>
			item.schedule?.remainingDurationMs === 0 &&
			(item.location.scope === LocationScopeEnumSchema.enum.Job ||
				item.location.scope === LocationScopeEnumSchema.enum.Reserved) &&
			item.location.jobId === job.id,
	);
	if (expired.length > 0)
		return expired.map(
			(item): readJobRunBlockersFx.Blocker => ({
				type: "expired-material",
				itemId: item.id,
			}),
		);
	// An admitted job keeps running after its depleted owner leaves the Board.
	// Its line was already validated at start; the detached owner has no live grid rules.
	if (
		runtime.items.some(
			(item) =>
				item.id === job.ownerItemId &&
				item.location.scope === LocationScopeEnumSchema.enum.Terminal,
		)
	)
		return [];
	const { line, owner } = yield* readBoardItemLineFx({
		lineUid: job.lineUid,
		ownerItemId: job.ownerItemId,
		runtime,
	});
	return yield* resolveLiveJobRulesFx({
		line,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	});
});
