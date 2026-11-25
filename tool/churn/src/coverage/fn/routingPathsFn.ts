type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Matches the verified first steps and ready retry to their native search branches. */
export const routingPathsFn = (
	checked: number,
	native:
		| {
				readonly groupTargets: Branch;
				readonly earlierTarget: Branch;
				readonly noChoice: Branch;
				readonly masked: Branch;
				readonly positioned: Branch;
				readonly hidden: Branch;
				readonly shown: Branch;
		  }
		| undefined,
) => [
	{
		path: "A Move toward a Group takes the legal first step to the earlier of two tied targets",
		checks: checked,
		hits: native?.groupTargets.falseHits,
	},
	{
		path: "The routing search replaces its discovered target with an earlier tied cell",
		checks: checked,
		hits: native?.earlierTarget.trueHits,
	},
	{
		path: "Wander picks one of two legal neighbors and advances the RNG once",
		checks: checked,
		hits: native?.noChoice.falseHits,
	},
	{
		path: "A boxed-in Wander leaves its original Job ready at zero",
		checks: checked,
		hits: native?.noChoice.trueHits,
	},
	{
		path: "Wander omits the disabled neighbor on the masked Board",
		checks: checked,
		hits: native?.masked.trueHits,
	},
	{
		path: "Position Drop places the dispatch output next to its disabled coordinate",
		checks: checked,
		hits: native?.positioned.trueHits,
	},
	{
		path: "Board production refuses the hidden dispatch Recipe",
		checks: checked,
		hits: native?.hidden.trueHits,
	},
	{
		path: "Production status shows the dispatch Recipe only within its time window",
		checks: checked,
		hits: native?.shown.falseHits,
	},
];
