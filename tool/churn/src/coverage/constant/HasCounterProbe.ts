import { Uids } from "../../world/constant/Uids";

const targets = [
	{
		uid: Uids.maskCounterOnCompanion,
		title: "Mask Counter on the companion",
		present: false,
	},
	{
		uid: Uids.maskCounterOnProbe,
		title: "Mask Counter on Self",
		present: true,
	},
	{
		uid: Uids.listCounterOnProbe,
		title: "List Counter on Self",
		present: true,
	},
	{
		uid: Uids.listCounterOnCompanion,
		title: "List Counter on the companion",
		present: false,
	},
] as const;

// A miss must skip a live entry with a higher index before it can return false.
const trailing = {
	uid: Uids.listCounterAfterMiss,
	title: "Counter above the missing list entry",
};

/** Places a present and an absent Counter on each side of the catalog's mask boundary. */
export const HasCounterProbe = {
	firstIndex: 62,
	targets,
	trailing,
	contact: {
		walker: Uids.maskCounterOnProbe,
		receiver: Uids.listCounterOnProbe,
	},
	selfCounters: [
		...targets.filter(({ present }) => present),
		trailing,
	],
	gates: targets.map(({ uid, title, present }, index) => ({
		title: `Presence of ${title}`,
		root: {
			type: "has-counter" as const,
			counterUid: uid,
		},
		conditionUid: Uids.firstPresenceGate + 2 * index,
		counterUid: Uids.firstPresenceGate + 2 * index + 1,
		present,
	})),
} as const;
