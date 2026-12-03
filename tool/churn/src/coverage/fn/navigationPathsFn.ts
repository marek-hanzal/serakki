type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** These checks run once before the repeating Inventory workload. */
export const navigationPathsFn = (
	checked: number,
	native:
		| {
				readonly secondStart: Branch;
				readonly artwork: Branch;
				readonly global: Branch;
				readonly noPrevious: Branch;
		  }
		| undefined,
) => [
	{
		path: "A second Game start refuses the initialized Session",
		checks: checked,
		hits: native?.secondStart.trueHits,
	},
	{
		path: "Artwork reads the fallback outside its authored time window",
		checks: checked,
		hits: native?.artwork.falseHits,
	},
	{
		path: "Artwork switches to the selected Material at the window start",
		checks: checked,
		hits: native?.artwork.trueHits,
	},
	{
		path: "A Job enters and rebuilds its preinitialized global Space in one completion",
		checks: checked,
		hits: native?.global.trueHits,
	},
	{
		path: "Previous navigation with no history leaves the startup sequence intact",
		checks: checked,
		hits: native?.noPrevious.trueHits,
	},
	{
		path: "A Job on the Archive returns to its previous Space and records the Archive in history",
		checks: checked,
		hits: native?.noPrevious.falseHits,
	},
];
