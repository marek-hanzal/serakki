export const DropItemRejectedReason = {
	UnsupportedTarget: "unsupported-target",
	Occupied: "occupied",
	Blocked: "blocked",
	StaleSource: "stale-source",
	StaleTarget: "stale-target",
	InvalidSource: "invalid-source",
	InvalidTarget: "invalid-target",
} as const;

export type DropItemRejectedReason =
	(typeof DropItemRejectedReason)[keyof typeof DropItemRejectedReason];
