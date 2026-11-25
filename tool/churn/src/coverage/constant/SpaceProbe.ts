import { Uids } from "../../world/constant/Uids";

/** The same two recipes exchange availability when the reach Board commits its new layout. */
export const SpaceProbe = [
	{
		spaceUid: Uids.reachBoard,
		conditionUid: Uids.originalSpaceCondition,
		lineUid: Uids.originalSpaceLine,
		title: "Original reach layout",
	},
	{
		spaceUid: Uids.compactBoard,
		conditionUid: Uids.compactSpaceCondition,
		lineUid: Uids.compactSpaceLine,
		title: "Compact reset layout",
	},
] as const;
