import { Uids } from "../../world/constant/Uids";

/** The three overlapping Groups and two close cells make a complete payment require two reassignments. */
export const AllocationProbe = {
	groups: [
		{
			uid: Uids.pressStock,
			title: "Press stock",
		},
		{
			uid: Uids.fittingStock,
			title: "Fitting stock",
		},
		{
			uid: Uids.fasteningStock,
			title: "Fastening stock",
		},
	],
	stock: [
		{
			uid: Uids.steelBlank,
			title: "Steel blank",
			groups: [
				Uids.pressStock,
			],
		},
		{
			uid: Uids.flatBracket,
			title: "Flat bracket",
			groups: [
				Uids.pressStock,
				Uids.fittingStock,
			],
		},
		{
			uid: Uids.lockingCollar,
			title: "Locking collar",
			groups: [
				Uids.fittingStock,
				Uids.fasteningStock,
			],
		},
		{
			uid: Uids.retainingPin,
			title: "Retaining pin",
			groups: [
				Uids.fasteningStock,
			],
		},
	],
} as const;
