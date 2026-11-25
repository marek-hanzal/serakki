import { Uids } from "../constant/Uids";

/** Common authored appearance for the churn fixture's Items. */
export const itemFn = (uid: number, title: string) => ({
	uid,
	title,
	ui: "detail" as const,
	trigger: "open" as const,
	artwork: {
		materialUid: Uids.material,
		scale: 1,
	},
});
