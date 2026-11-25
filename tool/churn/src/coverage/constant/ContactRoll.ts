import { Uids } from "../../world/constant/Uids";

/** Distinct replacements and cargo identify the weighted selection and the draws inside its rolls. */
export const ContactRoll = {
	replacements: [
		{
			itemUid: Uids.contactIronReceiver,
			title: "Iron receiver after contact",
			weight: 1,
		},
		{
			itemUid: Uids.contactCopperReceiver,
			title: "Copper receiver after contact",
			weight: 3,
		},
	],
	chance: 35,
	beforeItemUid: Uids.billet,
	quantity: {
		itemUid: Uids.ore,
		range: {
			min: 1,
			max: 2,
		},
	},
	afterItemUid: Uids.shipment,
} as const;
