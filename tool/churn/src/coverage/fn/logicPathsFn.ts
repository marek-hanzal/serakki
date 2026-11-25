import { HintProbe } from "../constant/HintProbe";
import { LogicProbe } from "../constant/LogicProbe";
import { OrHintProbe } from "../constant/OrHintProbe";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Compares group reductions and hint search against the expected decisions in Tick and status. */
export const logicPathsFn = (
	pulses: number,
	pinnedContacts: number,
	resetContacts: number,
	native:
		| {
				readonly isAnd: Branch;
				readonly undecided: Branch;
				readonly nextChild: Branch;
				readonly orRejected: Branch;
				readonly withoutExplanation: Branch;
				readonly blockingHint: Branch;
				readonly noLastHint: Branch;
				readonly pastLastHint: Branch;
		  }
		| undefined,
) => {
	const reductions = LogicProbe.gates.flatMap(({ reductions }) => [
		...reductions,
	]);
	const and = reductions.filter(([operator]) => operator === "and");
	const or = reductions.filter(([operator]) => operator === "or");
	const hintDecisions = HintProbe.and.statusDecisions;
	const searching = hintDecisions.filter((decision) => decision === "searching").length;
	const found = hintDecisions.filter((decision) => decision === "foundHint").length;
	const noHint = hintDecisions.filter((decision) => decision === "noLastHint").length;
	const past = hintDecisions.filter((decision) => decision === "pastLastHint").length;
	const extraAnd = HintProbe.and.tickChecks + hintDecisions.length;
	const extraOr = 2 * OrHintProbe.decisions.length;
	const orAccepted = 2 * OrHintProbe.decisions.filter((decision) => decision === "accepted").length;
	const orExhausted =
		2 * OrHintProbe.decisions.filter((decision) => decision === "exhausted").length;
	const orContinued = extraOr - orAccepted - orExhausted;
	const decided =
		reductions.filter(([, decision]) => decision === "decided").length +
		2 * HintProbe.and.tickChecks +
		orAccepted;
	const next =
		reductions.filter(([, decision]) => decision === "next").length + searching + orContinued;
	const undecided = reductions.length + extraAnd + extraOr - decided;
	const withoutExplanation =
		and.filter(([, decision]) => decision === "decided").length + HintProbe.and.tickChecks;
	// Each contact's receiver AND passes all its children and reaches the end once.
	const contactGroups = pinnedContacts + resetContacts;
	const contactReductions = 2 * pinnedContacts + 3 * resetContacts;
	return [
		{
			path: "Compiled AND considers a child",
			checks: (and.length + extraAnd) * pulses + contactReductions,
			hits: native?.isAnd.trueHits,
		},
		{
			path: "Compiled OR considers a child",
			checks: (or.length + extraOr) * pulses,
			hits: native?.isAnd.falseHits,
		},
		{
			path: "Group result decided by a child",
			checks: decided * pulses,
			hits: native?.undecided.falseHits,
		},
		{
			path: "Group result still undecided after a child",
			checks: undecided * pulses + contactReductions,
			hits: native?.undecided.trueHits,
		},
		{
			path: "Undecided group reads the next child",
			checks: next * pulses + contactReductions - contactGroups,
			hits: native?.nextChild.trueHits,
		},
		{
			path: "Undecided group exhausts its children",
			checks: (undecided - next) * pulses + contactGroups,
			hits: native?.nextChild.falseHits,
		},
		{
			path: "AND rejection without an explanation",
			checks: withoutExplanation * pulses,
			hits: native?.withoutExplanation.trueHits,
		},
		{
			path: "AND rejection considers an explanation",
			checks: hintDecisions.length * pulses,
			hits: native?.withoutExplanation.falseHits,
		},
		{
			path: "AND rejected Rule has the blocking hint",
			checks: found * pulses,
			hits: native?.blockingHint.trueHits,
		},
		{
			path: "AND rejected Rule has no hint",
			checks: (hintDecisions.length - found) * pulses,
			hits: native?.blockingHint.falseHits,
		},
		{
			path: "AND group has no authored hint",
			checks: noHint * pulses,
			hits: native?.noLastHint.trueHits,
		},
		{
			path: "AND group has an authored hint to consider",
			checks: (past + searching) * pulses,
			hits: native?.noLastHint.falseHits,
		},
		{
			path: "AND group has passed its last hint",
			checks: past * pulses,
			hits: native?.pastLastHint.trueHits,
		},
		{
			path: "AND group can still find a hint",
			checks: searching * pulses,
			hits: native?.pastLastHint.falseHits,
		},
		{
			path: "Exhausted OR keeps its selected rejection",
			checks: (or.filter(([, decision]) => decision === "exhausted").length + orExhausted) * pulses,
			hits: native?.orRejected.trueHits,
		},
		{
			path: "Accepted OR leaves no rejection",
			checks: (or.filter(([, decision]) => decision === "decided").length + orAccepted) * pulses,
			hits: native?.orRejected.falseHits,
		},
	];
};
