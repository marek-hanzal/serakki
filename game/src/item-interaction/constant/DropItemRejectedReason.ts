export const DropItemRejectedReason = {
	Occupied: "occupied",
	Blocked: "blocked",
	StaleSource: "stale-source",
	StaleTarget: "stale-target",
	InvalidTarget: "invalid-target",
} as const;

export type DropItemRejectedReason =
	(typeof DropItemRejectedReason)[keyof typeof DropItemRejectedReason];
