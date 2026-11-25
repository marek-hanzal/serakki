import { ClockProbe } from "../constant/ClockProbe";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Matches the authored time windows against the observed pulses on both sides of midnight. */
export const clockPathsFn = (
	late: number,
	midnight: number,
	{
		routing,
		transport,
	}: {
		readonly routing: number;
		readonly transport: number;
	},
	native:
		| {
				readonly timeBounds: Branch;
				readonly linearFrom: Branch;
				readonly linearUntil: Branch;
				readonly wrappedFrom: Branch;
				readonly wrappedUntil: Branch;
				readonly navigation: {
					readonly artwork: Branch;
				};
		  }
		| undefined,
) => {
	const linear = ClockProbe.windows.filter(({ wraps }) => !wraps);
	const wrapped = ClockProbe.windows.filter(({ wraps }) => wraps);
	/* Dispatch reads twice on each side of its window. The courier reads the second Tick during delivery. */
	const otherStarts = (native?.navigation.artwork.trueHits ?? 0) + 2 * routing + transport;
	const otherEarly = (native?.navigation.artwork.falseHits ?? 0) + 2 * routing;
	const outcomeBranchFn = (branch: Branch | undefined, otherTrue: number, otherFalse = 0) =>
		branch && {
			trueHits: branch.trueHits - otherTrue,
			falseHits: branch.falseHits - otherFalse,
		};
	const comparisonsFn = (
		path: string,
		windows: typeof ClockProbe.windows,
		test: "startReached" | "beforeEnd",
		branch: Branch | undefined,
	) =>
		[
			true,
			false,
		].map((result) => ({
			path: `${path} ${result}`,
			checks: windows.reduce(
				(total, window) =>
					total +
					Number(window.late[test] === result) * late +
					Number(window.midnight[test] === result) * midnight,
				0,
			),
			hits: result ? branch?.trueHits : branch?.falseHits,
		}));
	return [
		{
			path: "Outcome.available Time linear range",
			checks: (late + midnight) * linear.length,
			hits: outcomeBranchFn(native?.timeBounds, otherStarts + otherEarly)?.trueHits,
		},
		{
			path: "Outcome.available Time wrapped range",
			checks: (late + midnight) * wrapped.length,
			hits: native?.timeBounds.falseHits,
		},
		...comparisonsFn(
			"Time linear start reached",
			linear,
			"startReached",
			outcomeBranchFn(native?.linearFrom, otherStarts, otherEarly),
		),
		...comparisonsFn(
			"Time linear before end",
			linear,
			"beforeEnd",
			outcomeBranchFn(native?.linearUntil, otherStarts),
		),
		...comparisonsFn("Time wrapped start reached", wrapped, "startReached", native?.wrappedFrom),
		...comparisonsFn("Time wrapped before end", wrapped, "beforeEnd", native?.wrappedUntil),
	];
};
