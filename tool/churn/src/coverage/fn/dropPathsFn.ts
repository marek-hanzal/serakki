type Branch = {
	readonly trueHits: number;
};

/** Pairs each verified Drop receipt and assistance preview with its executed native branch. */
export const dropPathsFn = (
	cycles: number,
	native:
		| {
				readonly reject: Branch;
				readonly ignore: Branch;
				readonly move: Branch;
				readonly contact: Branch;
				readonly exactIgnore: Branch;
				readonly exactSource: Branch;
				readonly exactTarget: Branch;
				readonly semantic: Branch;
				readonly exact: Branch;
				readonly assistance: Branch;
		  }
		| undefined,
) => [
	{
		path: "Drop rejects a retired target and both stale exact revisions",
		checks: 3 * cycles,
		hits: native?.reject.trueHits,
	},
	{
		path: "Active and exact Drops on the source cell leave the Item in place",
		checks: 2 * cycles,
		hits: native?.ignore.trueHits,
	},
	{
		path: "Active, exact and semantic Drops move the original Item into a vacant cell",
		checks: 3 * cycles,
		hits: native?.move.trueHits,
	},
	{
		path: "Drop contact retires both actors and places a new Item",
		checks: cycles,
		hits: native?.contact.trueHits,
	},
	{
		path: "Exact Drop ignores the source cell before checking revisions",
		checks: cycles,
		hits: native?.exactIgnore.trueHits,
	},
	{
		path: "Exact Drop rejects the original revision of the returned source",
		checks: cycles,
		hits: native?.exactSource.trueHits,
	},
	{
		path: "Exact Drop rejects the original revision of the returned target",
		checks: cycles,
		hits: native?.exactTarget.trueHits,
	},
	{
		path: "Semantic Drop uses the same returned source with its observed identity",
		checks: cycles,
		hits: native?.semantic.trueHits,
	},
	{
		path: "Exact Drop admits command payloads with empty and occupied targets",
		checks: 4 * cycles,
		hits: native?.exact.trueHits,
	},
	{
		path: "Simple mode suggests the new live contact target",
		checks: cycles,
		hits: native?.assistance.trueHits,
	},
];
