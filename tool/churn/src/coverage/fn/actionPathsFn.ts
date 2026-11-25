type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Matches each verified click or cancellation with its native admission path. */
export const actionPathsFn = (
	cycles: number,
	native:
		| {
				readonly stale: Branch;
				readonly open: Branch;
				readonly started: Branch;
				readonly manyRecipes: Branch;
				readonly missingJob: Branch;
				readonly disabledCancel: Branch;
		  }
		| undefined,
) => [
	{
		path: "Activation ignores the old position after Swap",
		checks: cycles,
		hits: native?.stale.trueHits,
	},
	{
		path: "Open trigger requests Detail without changing the Session",
		checks: cycles,
		hits: native?.open.trueHits,
	},
	{
		path: "Action starts and completes the exact shortcut Job",
		checks: cycles,
		hits: native?.started.trueHits,
	},
	{
		path: "Action double-click preserves the already started Job",
		checks: cycles,
		hits: native?.started.falseHits,
	},
	{
		path: "Tool activation starts the only Recipe",
		checks: cycles,
		hits: native?.manyRecipes.falseHits,
	},
	{
		path: "Detail cancels a paid Job without refunding Ore",
		checks: cycles,
		hits: native?.disabledCancel.falseHits,
	},
	{
		path: "Detail cancellation ignores retired Job IDs with and without other work",
		checks: 2 * cycles,
		hits: native?.missingJob.trueHits,
	},
];
