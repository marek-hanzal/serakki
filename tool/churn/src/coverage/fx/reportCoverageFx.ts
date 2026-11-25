// long-file: 257 lines; one coverage report reconciles the verified scenarios with native hits and run completion.
import { Effect } from "effect";
import type { ReplySchema } from "../../worker/schema/ReplySchema";
import { actionPathsFn } from "../fn/actionPathsFn";
import { allocationPathsFn } from "../fn/allocationPathsFn";
import { atmospherePathsFn } from "../fn/atmospherePathsFn";
import { clockPathsFn } from "../fn/clockPathsFn";
import { counterRangePathsFn } from "../fn/counterRangePathsFn";
import { deadlinePathsFn } from "../fn/deadlinePathsFn";
import { dropPathsFn } from "../fn/dropPathsFn";
import { hasCounterPathsFn } from "../fn/hasCounterPathsFn";
import { holdPathsFn } from "../fn/holdPathsFn";
import { logicPathsFn } from "../fn/logicPathsFn";
import { navigationPathsFn } from "../fn/navigationPathsFn";
import { patternTotalsFn } from "../fn/patternTotalsFn";
import { populationPathsFn } from "../fn/populationPathsFn";
import { prerequisitePathsFn } from "../fn/prerequisitePathsFn";
import { routingPathsFn } from "../fn/routingPathsFn";
import { settlementPathsFn } from "../fn/settlementPathsFn";
import { stepPathsFn } from "../fn/stepPathsFn";
import { transportPathsFn } from "../fn/transportPathsFn";
import { viewPathsFn } from "../fn/viewPathsFn";
import { readNativeCoverageFx } from "./readNativeCoverageFx";

type Path = {
	readonly path: string;
	readonly checks: number;
	readonly hits: number | undefined;
	readonly atLeast?: boolean;
};

/** A path earns coverage when its verified state also meets its native branch count. */
export const reportCoverageFx = ({
	addon,
	output,
	branchProfile,
	counts,
	restoreAtCycle,
}: {
	addon: string;
	output: string;
	branchProfile?: string;
	counts?: ReplySchema.Type["counts"];
	restoreAtCycle?: number;
}) =>
	Effect.promise(async () => {
		const { native, error } =
			branchProfile === undefined
				? {
						native: undefined,
						error: undefined,
					}
				: await Effect.runPromise(
						readNativeCoverageFx({
							addon,
							output,
							branchProfile,
						}),
					).then(
						(native) => ({
							native,
							error: undefined,
						}),
						(cause) => ({
							native: undefined,
							error: String(cause),
						}),
					);
		const late = counts?.rollbacks ?? 0;
		const midnight = counts?.retries ?? 0;
		const pattern = native?.pattern;
		const patternTotals = patternTotalsFn(counts);
		const pinnedContacts = counts?.pinnedContacts ?? 0;
		const resetContacts = counts?.resetContacts ?? 0;
		const routingChecks = counts?.routingChecks ?? 0;
		const transportChecks = counts?.transportChecks ?? 0;
		const chanceTicket = native?.outcome.chanceTicket;
		const weighted = native?.outcome.gated;
		const contactCounterReads = 2 * pinnedContacts;
		const spaceChecks = (counts?.populationAfterMove ?? 0) + late + midnight;
		const paths = [
			...counterRangePathsFn(late, midnight, contactCounterReads, native?.counterRange),
			...prerequisitePathsFn(late + midnight, contactCounterReads, native?.prerequisites),
			...clockPathsFn(
				late,
				midnight,
				{
					routing: routingChecks,
					transport: transportChecks,
				},
				native,
			),
			...populationPathsFn(counts, native),
			...stepPathsFn(counts, native, restoreAtCycle),
			...holdPathsFn(
				counts?.holdCycles ?? 0,
				counts?.startupChecks ?? 0,
				routingChecks,
				native?.hold,
			),
			...viewPathsFn(counts?.cycles ?? 0, counts?.startupChecks ?? 0, routingChecks, native?.view),
			...settlementPathsFn(counts?.cycles ?? 0, counts?.restores ?? 0, native?.settlement),
			...actionPathsFn(counts?.cycles ?? 0, native?.action),
			...dropPathsFn(counts?.cycles ?? 0, native?.drop),
			...allocationPathsFn(counts?.cycles ?? 0, counts?.materialRaces ?? 0, native?.allocation),
			...navigationPathsFn(counts?.startupChecks ?? 0, native?.navigation),
			...routingPathsFn(routingChecks, native?.routing),
			...deadlinePathsFn(counts?.deadlineChecks ?? 0, native?.deadlines),
			...transportPathsFn(transportChecks, native?.transport),
			{
				path: "Pattern occupancy mask",
				checks: patternTotals.occupancy,
				hits: pattern?.occupancy.trueHits,
			},
			{
				path: "Pattern typed cells",
				checks: patternTotals.typed,
				hits: pattern?.occupancy.falseHits,
			},
			{
				path: "Pattern required bits matched",
				checks: patternTotals.requiredMatched,
				hits: pattern?.required.trueHits,
			},
			{
				path: "Pattern required bit missing",
				checks: patternTotals.requiredMissing,
				hits: pattern?.required.falseHits,
			},
			{
				path: "Pattern empty bits matched",
				checks: patternTotals.emptyMatched,
				hits: pattern?.empty.trueHits,
			},
			{
				path: "Pattern empty bit occupied",
				checks: patternTotals.emptyOccupied,
				hits: pattern?.empty.falseHits,
			},
			{
				path: "Pattern typed match",
				checks: patternTotals.typedMatched,
				// Each typed evaluation returns at its first rejected cell or passes every cell.
				hits: pattern && pattern.occupancy.falseHits - pattern.rejected.trueHits,
			},
			{
				path: "Pattern typed rejection",
				checks: patternTotals.typedRejected,
				hits: pattern?.rejected.trueHits,
			},
			{
				path: "Pattern reads from a shared snapshot",
				checks: patternTotals.sharedSnapshot,
				hits: native?.patternSnapshot.trueHits,
			},
			{
				path: "Pattern reads the outer Board at the moved contact origin",
				checks: patternTotals.splitSnapshot,
				hits: native?.patternSnapshot.falseHits,
			},
			{
				path: "InSpace active definition matches",
				checks: spaceChecks + resetContacts,
				hits: native?.spaceDefinition.trueHits,
			},
			{
				path: "InSpace active definition differs",
				checks: spaceChecks + 6 * resetContacts,
				hits: native?.spaceDefinition.falseHits,
			},
			{
				path: "InSpace reads from a shared snapshot",
				checks: 2 * spaceChecks + resetContacts,
				hits: native?.spaceSnapshot.trueHits,
			},
			{
				path: "InSpace reads the reset Board at Move contact",
				checks: 6 * resetContacts,
				hits: native?.spaceSnapshot.falseHits,
			},
			...atmospherePathsFn(late, midnight, pinnedContacts, native?.atmosphere),
			...hasCounterPathsFn(late + midnight, resetContacts, native),
			...logicPathsFn(late + midnight, pinnedContacts, resetContacts, native?.logic),
			{
				path: "Weighted Outcome selection on refused completion and retry",
				checks: late + midnight,
				hits: native?.outcome.precomputed.trueHits,
			},
			{
				path: "Chance 0% skips the outcome group",
				checks: resetContacts,
				hits: native?.outcome.nonzero.falseHits,
			},
			{
				path: "Chance 100% takes the outcome group directly",
				checks: resetContacts,
				hits: native?.outcome.guaranteed.trueHits,
			},
			{
				path: "Chance compares a drawn ticket",
				checks: 2 * resetContacts,
				hits: chanceTicket && chanceTicket.trueHits + chanceTicket.falseHits,
			},
			{
				path: "Weighted Outcome selects among gated sets",
				checks: 3 * resetContacts,
				hits: weighted?.dispatch.trueHits,
			},
			{
				path: "Weighted selection excludes an unavailable set",
				checks: 3 * resetContacts,
				hits: weighted?.unavailable.trueHits,
			},
			{
				path: "Weighted selection returns with no eligible set",
				checks: resetContacts,
				hits: weighted?.noEligible.trueHits,
			},
			{
				path: "Weighted selection takes the sole eligible set without a draw",
				checks: resetContacts,
				hits: weighted?.oneEligible.trueHits,
			},
			{
				path: "Weighted selection draws among multiple eligible sets",
				checks: resetContacts,
				hits: weighted?.oneEligible.falseHits,
			},
			{
				path: "Gated weighted choice compares the drawn ticket to its boundary",
				checks: resetContacts,
				hits: weighted && weighted.boundary.trueHits + weighted.boundary.falseHits,
			},
		].map((entry: Path) => {
			const { checks, hits } = entry;
			return {
				...entry,
				covered: checks > 0 && (entry.atLeast ? (hits ?? 0) >= checks : hits === checks),
			};
		});
		const missing = paths
			.filter(({ checks, covered }) => checks === 0 || (branchProfile !== undefined && !covered))
			.map(({ path }) => path);
		const status =
			missing.length > 0
				? "incomplete"
				: branchProfile === undefined
					? "state-verified"
					: "covered";
		return {
			status,
			paths,
			missing,
			native,
			error,
		};
	});
