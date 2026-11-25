type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Pairs the observed Board gesture with the branches that admit, defer and release its work. */
export const holdPathsFn = (
	cycles: number,
	startupChecks: number,
	routingChecks: number,
	native:
		| {
				readonly start: Branch;
				readonly job: Branch;
				readonly pulse: Branch;
				readonly cancel: Branch;
				readonly target: Branch;
				readonly swap: Branch;
		  }
		| undefined,
) => [
	{
		path: "Board production dispatches paid work, the Archive return and both visibility checks",
		checks: 2 * cycles + startupChecks + 2 * routingChecks,
		hits: native?.start.trueHits,
	},
	{
		path: "Job completion defers on the held owner",
		checks: 2 * cycles,
		hits: native?.job.trueHits,
	},
	{
		path: "Interval skips the held owner's due pulse",
		checks: cycles,
		hits: native?.pulse.trueHits,
	},
	{
		path: "Cancel releases the matching gesture",
		checks: 2 * cycles,
		hits: native?.cancel.trueHits,
	},
	{
		path: "Cancel ignores an obsolete gesture",
		checks: cycles,
		hits: native?.cancel.falseHits,
	},
	{
		path: "Hover accepts a newer target revision",
		checks: 2 * cycles,
		hits: native?.target.falseHits,
	},
	{
		path: "Hover ignores an older target revision",
		checks: cycles,
		hits: native?.target.trueHits,
	},
	{
		path: "Swap exchanges Items on the same Board",
		checks: cycles,
		hits: native?.swap.falseHits,
	},
];
