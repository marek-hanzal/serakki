type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Matches the verified allocation and material race results to their native branches. */
export const allocationPathsFn = (
	cycles: number,
	materialRaces: number,
	native:
		| {
				readonly heldMaterial: Branch;
				readonly chainRoot: Branch;
				readonly shortage: Branch;
				readonly retiredMaterial: Branch;
		  }
		| undefined,
) => [
	{
		path: "Held stock blocks both material preview and actual start",
		checks: 3 * cycles,
		hits: native?.heldMaterial.trueHits,
	},
	{
		path: "Start reports the exact missing input after a hold or relocation",
		checks: cycles + materialRaces,
		hits: native?.shortage.trueHits,
	},
	{
		path: "Relocation rejects the exact material already consumed by a Job start",
		checks: materialRaces,
		hits: native?.retiredMaterial.trueHits,
	},
	{
		path: "Overlapping material groups reassign two earlier requests",
		checks: 4 * cycles,
		hits: native?.chainRoot.falseHits,
	},
	{
		path: "Material preview and payment complete the two-link reassignment",
		checks: 2 * cycles,
		hits: native?.chainRoot.trueHits,
	},
];
