import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { readBoardJobLineFx } from "~/line-execution/fx/readBoardJobLineFx";
import type { LineRuleBlockerSchema } from "~/line-execution/schema/LineRuleBlockerSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

import { resolveLiveJobRulesFx } from "~/line-execution/fx/resolveLiveJobRulesFx";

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
	const { line, owner } = yield* readBoardJobLineFx({
		job,
		runtime,
	});
	return yield* resolveLiveJobRulesFx({
		line,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	});
});
