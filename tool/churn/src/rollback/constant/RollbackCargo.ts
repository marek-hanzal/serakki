import { Uids } from "../../world/constant/Uids";

/** Both alternatives pressure the same one-cell sink and produce one distinguishable Item. */
export const RollbackCargo = [
	{
		itemUid: Uids.plug,
		weight: 1,
	},
	{
		itemUid: Uids.shipment,
		weight: 3,
	},
] as const;
