export const DropItemIgnoredReason = {
	SameLocation: "same-location",
} as const;

export type DropItemIgnoredReason =
	(typeof DropItemIgnoredReason)[keyof typeof DropItemIgnoredReason];
