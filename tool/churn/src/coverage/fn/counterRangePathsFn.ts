import { CounterRangeProbe } from "../constant/CounterRangeProbe";
import { PrerequisiteProbe } from "../constant/PrerequisiteProbe";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};
type NativeBound = {
	readonly present: Branch;
	readonly inclusive: Branch;
	readonly rejected: Branch;
};
type Observation = {
	readonly defined: boolean;
	readonly inclusive: boolean;
	readonly rejected: boolean;
	readonly count: number;
};

const boundPathsFn = (
	bound: "minimum" | "maximum",
	observations: readonly Observation[],
	native: NativeBound | undefined,
) => {
	const countFn = (entries: readonly Observation[]) =>
		entries.reduce((sum, { count }) => sum + count, 0);
	const compared = observations.filter(({ defined }) => defined);
	const present = countFn(compared);
	const included = countFn(compared.filter(({ inclusive }) => inclusive));
	const rejected = countFn(compared.filter(({ rejected }) => rejected));
	return [
		{
			path: `Counter ${bound} present`,
			checks: present,
			hits: native?.present.trueHits,
		},
		{
			path: `Counter ${bound} omitted`,
			checks: countFn(observations) - present,
			hits: native?.present.falseHits,
		},
		{
			path: `Counter ${bound} inclusive`,
			checks: included,
			hits: native?.inclusive.trueHits,
		},
		{
			path: `Counter ${bound} exclusive`,
			checks: present - included,
			hits: native?.inclusive.falseHits,
		},
		{
			path: `Counter ${bound} rejects`,
			checks: rejected,
			hits: native?.rejected.trueHits,
		},
		{
			path: `Counter ${bound} accepts`,
			checks: present - rejected,
			hits: native?.rejected.falseHits,
		},
	];
};

/** A rejected minimum skips the maximum, even when the authored range has both bounds. */
export const counterRangePathsFn = (
	late: number,
	midnight: number,
	contactReads: number,
	native:
		| {
				readonly valueSnapshot: Branch;
				readonly minimum: NativeBound;
				readonly maximum: NativeBound;
		  }
		| undefined,
) => {
	const observations = CounterRangeProbe.gates.flatMap((gate) => [
		{
			bounds: gate.bounds,
			result: gate.late,
			count: late,
		},
		{
			bounds: gate.bounds,
			result: gate.midnight,
			count: midnight,
		},
	]);
	for (const gate of PrerequisiteProbe.gates) {
		if (gate.allows)
			observations.push({
				bounds: gate.root,
				result: "allows",
				count: late + midnight,
			});
	}
	const minimum = observations.map(({ bounds, result, count }) => ({
		defined: bounds.min !== undefined,
		inclusive: bounds.minInclusive !== false,
		rejected: result === "minimumRejects",
		count,
	}));
	const maximum = observations
		.filter(({ result }) => result !== "minimumRejects")
		.map(({ bounds, result, count }) => ({
			defined: bounds.max !== undefined,
			inclusive: bounds.maxInclusive !== false,
			rejected: result === "maximumRejects",
			count,
		}));
	// Both contact gates use equal, inclusive bounds and must pass before the merge can be verified.
	const contact = {
		defined: true,
		inclusive: true,
		rejected: false,
		count: contactReads,
	};
	return [
		...boundPathsFn(
			"minimum",
			[
				...minimum,
				contact,
			],
			native?.minimum,
		),
		...boundPathsFn(
			"maximum",
			[
				...maximum,
				contact,
			],
			native?.maximum,
		),
		{
			path: "Counter value reads the shared snapshot",
			checks: observations.reduce((sum, { count }) => sum + count, 0),
			hits: native?.valueSnapshot.trueHits,
		},
		{
			path: "Counter value reads Self at Move contact",
			checks: contactReads,
			hits: native?.valueSnapshot.falseHits,
		},
	];
};
