import { CounterRangeProbe } from "../constant/CounterRangeProbe";
import { HasCounterProbe } from "../constant/HasCounterProbe";
import { PrerequisiteProbe } from "../constant/PrerequisiteProbe";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Matches the Counter precheck's mask, scan and choice of an explanatory missing Rule. */
export const prerequisitePathsFn = (
	pulses: number,
	contactReads: number,
	native:
		| {
				readonly snapshot: Branch;
				readonly withoutExplanation: Branch;
				readonly fitsMask: Branch;
				readonly maskMatches: Branch;
				readonly hasCounter: Branch;
				readonly firstMissing: Branch;
				readonly missingWithoutExplanation: Branch;
				readonly missingHasHint: Branch;
				readonly missing: Branch;
		  }
		| undefined,
) => {
	const { gates, scans, status } = PrerequisiteProbe;
	const completeMasks = CounterRangeProbe.gates.length;
	const incompleteMasks = gates.filter(({ fitsMask }) => fitsMask).length;
	const tickConditions = completeMasks + gates.length;
	const tickMisses = gates.filter(({ allows }) => !allows).length;
	const missing = tickMisses + status.length;
	const missingFn = (checked: number) =>
		!HasCounterProbe.selfCounters.some(({ uid }) => uid === checked);
	const scanMisses = scans.filter(missingFn).length;
	const explainedMisses = status
		.flatMap(({ scanned }) => [
			...scanned,
		])
		.filter(missingFn).length;
	const hints = status.filter(({ witness }) => "hint" in witness).length;
	return [
		{
			path: "Counter prerequisites read the shared snapshot",
			checks: (tickConditions + status.length) * pulses,
			hits: native?.snapshot.trueHits,
		},
		{
			path: "Counter prerequisites read Self at Move contact",
			checks: contactReads,
			hits: native?.snapshot.falseHits,
		},
		{
			path: "Numeric prerequisites checked without explanation",
			checks: tickConditions * pulses + contactReads,
			hits: native?.withoutExplanation.trueHits,
		},
		{
			path: "Numeric prerequisites checked for an explanation",
			checks: status.length * pulses,
			hits: native?.withoutExplanation.falseHits,
		},
		{
			path: "Numeric prerequisites fit the Counter mask",
			checks: (completeMasks + incompleteMasks) * pulses + contactReads,
			hits: native?.fitsMask.trueHits,
		},
		{
			path: "Numeric prerequisites extend beyond the Counter mask",
			checks: (gates.length - incompleteMasks) * pulses,
			hits: native?.fitsMask.falseHits,
		},
		{
			path: "Required Counter mask is complete",
			checks: completeMasks * pulses + contactReads,
			hits: native?.maskMatches.trueHits,
		},
		{
			path: "Required Counter mask is incomplete",
			checks: incompleteMasks * pulses,
			hits: native?.maskMatches.falseHits,
		},
		{
			path: "Prerequisite scan finds a Counter on Self",
			checks: (scans.length - scanMisses) * pulses,
			hits: native?.hasCounter.trueHits,
		},
		{
			path: "Prerequisite scan misses a Counter on Self",
			checks: scanMisses * pulses,
			hits: native?.hasCounter.falseHits,
		},
		{
			path: "Missing numeric Counter rejects before boolean evaluation",
			checks: missing * pulses,
			hits: native?.missing.trueHits,
		},
		{
			path: "Numeric prerequisites allow boolean evaluation",
			checks: (tickConditions - tickMisses) * pulses + contactReads,
			hits: native?.missing.falseHits,
		},
		{
			path: "Prerequisite scan records the first missing Rule",
			checks: missing * pulses,
			hits: native?.firstMissing.trueHits,
		},
		{
			path: "Prerequisite scan already recorded an earlier miss",
			checks: (scanMisses - missing) * pulses,
			hits: native?.firstMissing.falseHits,
		},
		{
			path: "Tick stops at the first missing prerequisite",
			checks: tickMisses * pulses,
			hits: native?.missingWithoutExplanation.trueHits,
		},
		{
			path: "Status checks a missing prerequisite for a hint",
			checks: explainedMisses * pulses,
			hits: native?.missingWithoutExplanation.falseHits,
		},
		{
			path: "A missing prerequisite supplies the blocking hint",
			checks: hints * pulses,
			hits: native?.missingHasHint.trueHits,
		},
		{
			path: "A missing prerequisite has no hint",
			checks: (explainedMisses - hints) * pulses,
			hits: native?.missingHasHint.falseHits,
		},
	];
};
