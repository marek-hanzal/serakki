import { Uids } from "../../world/constant/Uids";

/** The global Archive starts with Ore. Its replacement layout starts with the Guide. */
export const NavigationProbe = {
	window: {
		min: 10,
		max: 20,
	},
	spaces: [
		{
			uid: Uids.archive,
			title: "Archive",
			width: 2,
			height: 1,
			atmosphereUid: Uids.atmosphere,
			board: [
				{
					itemUid: Uids.ore,
					x: 0,
					y: 0,
				},
			],
		},
		{
			uid: Uids.archiveLayout,
			title: "Stocked archive",
			width: 2,
			height: 1,
			atmosphereUid: Uids.atmosphere,
			board: [
				{
					itemUid: Uids.archiveGuide,
					x: 1,
					y: 0,
				},
			],
		},
	],
} as const;
