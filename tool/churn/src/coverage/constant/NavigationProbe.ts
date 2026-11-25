import { Uids } from "../../world/constant/Uids";

/** Neither archive layout is initialized by Game start. Each publishes a distinct initial occupant. */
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
