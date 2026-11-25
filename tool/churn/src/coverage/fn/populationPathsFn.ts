import type { ReplySchema } from "../../worker/schema/ReplySchema";
import { PopulationProbe } from "../constant/PopulationProbe";
import { ReachProbe } from "../constant/ReachProbe";

const exactRangesFn = (counts: ReplySchema.Type["counts"] | undefined) => {
	const { expected, queries, ranges } = PopulationProbe;
	const beforeMove = counts?.populationBeforeMove ?? 0;
	const afterMove = counts?.populationAfterMove ?? 0;
	const rollbacks = counts?.rollbacks ?? 0;
	const retries = counts?.retries ?? 0;
	const totals = {
		board: 0,
		world: 0,
		below: 0,
		within: 0,
		above: 0,
	};
	const reaches = {
		self: 0,
		far: 0,
		close: 0,
		near: 0,
		"near-close": 0,
	};
	const tallyFn = (
		scope: "board" | "world",
		observed: number,
		expected: number,
		checks: number,
	) => {
		totals[scope] += checks;
		if (observed < expected) totals.below += checks;
		else if (observed === expected) totals.within += checks;
		else totals.above += checks;
	};
	for (const { query, count } of ranges) {
		const scope = queries[query].distance === "spaces" ? "world" : "board";
		tallyFn(scope, expected.beforeMove[query], count, 2 * beforeMove);
		tallyFn(scope, expected.stationary[query], count, afterMove + rollbacks);
		tallyFn(scope, expected.inventory[query], count, afterMove + rollbacks);
		tallyFn(scope, expected.afterRetry[query], count, retries);
	}
	for (const range of ReachProbe.ranges) {
		tallyFn("board", range.beforeMove, range.count, beforeMove);
		tallyFn("board", range.afterMove, range.count, afterMove + rollbacks);
		reaches[range.query.distance] += beforeMove + afterMove + rollbacks;
	}
	return {
		...totals,
		reaches,
	};
};

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Compares native reads and bound checks with the verified population gates. */
export const populationPathsFn = (
	counts: ReplySchema.Type["counts"] | undefined,
	native:
		| {
				readonly populationReach: Branch;
				readonly populationSnapshot: Branch;
				readonly populationMinimum: Branch;
				readonly populationMaximum: Branch;
				readonly reach: {
					readonly self: Branch;
					readonly far: Branch;
					readonly close: Branch;
					readonly near: Branch;
				};
		  }
		| undefined,
) => {
	const exact = exactRangesFn(counts);
	const pinnedContacts = counts?.pinnedContacts ?? 0;
	const runWhile = counts?.runWhileCycles ?? 0;
	/** One start and three Ticks read the same close ring. */
	const toolReads = 4 * runWhile;
	const reach = native?.reach;
	return [
		{
			path: "PopulationRange Board read",
			checks: exact.board + pinnedContacts + toolReads,
			hits: native?.populationReach.falseHits,
		},
		{
			path: "PopulationRange World read",
			checks: exact.world,
			hits: native?.populationReach.trueHits,
		},
		{
			path: "PopulationRange reads from a shared snapshot",
			checks: exact.board + exact.world + toolReads,
			hits: native?.populationSnapshot.trueHits,
		},
		{
			path: "PopulationRange reads the outer Board at Move contact",
			checks: pinnedContacts,
			hits: native?.populationSnapshot.falseHits,
		},
		{
			path: "PopulationRange below minimum",
			checks: exact.below + runWhile,
			hits: native?.populationMinimum.falseHits,
		},
		{
			path: "PopulationRange reached minimum",
			checks: exact.within + exact.above + 3 * runWhile,
			hits: native?.populationMinimum.trueHits,
		},
		{
			path: "PopulationRange within maximum",
			checks: exact.within + pinnedContacts,
			hits: native?.populationMaximum.trueHits,
		},
		{
			path: "PopulationRange above maximum",
			checks: exact.above,
			hits: native?.populationMaximum.falseHits,
		},
		{
			path: "Board reach self",
			checks: exact.reaches.self,
			hits: reach?.self.trueHits,
		},
		{
			path: "Board reach far",
			checks: exact.reaches.far,
			hits: reach?.far.trueHits,
		},
		{
			path: "Board reach close",
			checks: exact.reaches.close + pinnedContacts + toolReads,
			hits: reach?.close.trueHits,
		},
		{
			path: "Board reach near",
			checks: exact.reaches.near,
			hits: reach?.near.trueHits,
		},
		{
			path: "Board reach near-close",
			checks: exact.reaches["near-close"],
			// Once self and far return, only close and near-close skip the outer-ring mask.
			hits: reach && reach.near.falseHits - reach.close.trueHits,
		},
	];
};
