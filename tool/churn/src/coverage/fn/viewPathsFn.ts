type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Verifies each projection's exact number of checked visits while its source is live or retired. */
export const viewPathsFn = (
	cycles: number,
	startupChecks: number,
	routingChecks: number,
	native:
		| {
				readonly watchedJob: Branch;
				readonly paid: Branch;
				readonly unseenMaterial: Branch;
				readonly retiredCounters: Branch;
				readonly unavailable: Branch;
				readonly board: Branch;
				readonly missingLayout: Branch;
				readonly world: Branch;
				readonly missingItem: Branch;
				readonly duplicateInstance: Branch;
				readonly missingInstance: Branch;
				readonly instanceOnBoard: Branch;
		  }
		| undefined,
) => [
	{
		path: "Job start fact names the watched owner",
		checks: 2 * cycles,
		hits: native?.watchedJob.trueHits,
	},
	{
		path: "Publication retains visible paid Ore against the previous Board",
		checks: cycles,
		hits: native && native.paid.falseHits - 4 * cycles,
	},
	{
		path: "Publication omits paid Ore absent from the previous Board",
		checks: cycles,
		hits: native?.unseenMaterial.trueHits,
	},
	{
		path: "Removed Detail writes the captured Counters after a different Item reuses the cell",
		checks: cycles,
		hits: native?.retiredCounters.trueHits,
	},
	{
		path: "A new watch of the retired identity is unavailable",
		checks: cycles,
		hits: native?.unavailable.trueHits,
	},
	{
		path: "Board shows the swapped actors with the surviving Job",
		checks: cycles,
		hits: native?.board.trueHits,
	},
	{
		path: "Board read reports the retired Inventory missing",
		checks: cycles,
		hits: native?.board.falseHits,
	},
	{
		path: "Board layout shows the reused cell and the positioned output with the mask",
		checks: cycles + routingChecks,
		hits: native?.missingLayout.falseHits,
	},
	{
		path: "Board layout reports the retired Inventory missing",
		checks: cycles,
		hits: native?.missingLayout.trueHits,
	},
	{
		path: "World inspection agrees with the initial checkpoint",
		checks: startupChecks,
		hits: native?.world.trueHits,
	},
	{
		path: "Live inspection shows a held workshop and a restored Inventory subtree",
		checks: 2 * cycles,
		hits: native?.missingItem.falseHits,
	},
	{
		path: "Inspection reports the retired workshop missing",
		checks: cycles,
		hits: native?.missingItem.trueHits,
	},
	{
		path: "Instance filter deduplicates requested identities",
		checks: 2 * cycles,
		hits: native?.duplicateInstance.trueHits,
	},
	{
		path: "Instance filter reports both retired identities",
		checks: 2 * cycles,
		hits: native?.missingInstance.trueHits,
	},
	{
		path: "Instance filter excludes a live off-Board Item without marking it missing",
		checks: cycles,
		hits: native?.instanceOnBoard.falseHits,
	},
];
