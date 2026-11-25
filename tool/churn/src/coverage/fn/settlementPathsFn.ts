type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Counts the optional Counter copies and playlist changes observed across each checkpoint. */
export const settlementPathsFn = (
	cycles: number,
	restores: number,
	native:
		| {
				readonly differentCounter: Branch;
				readonly unchangedPlaylist: Branch;
		  }
		| undefined,
) => [
	{
		path: "Counter transfer copies the value and bounds captured at Replace",
		checks: cycles,
		hits: native?.differentCounter.falseHits,
	},
	{
		path: "Counter transfer skips a Counter absent on the retiring Item",
		checks: cycles,
		hits: native?.differentCounter.trueHits,
	},
	{
		path: "The second independent Outcome reselects the current playlist",
		checks: cycles,
		hits: native?.unchangedPlaylist.trueHits,
	},
	{
		path: "Playlist changes in contact, refused completion, retry and selected restore",
		checks: 3 * cycles + restores,
		hits: native?.unchangedPlaylist.falseHits,
	},
];
