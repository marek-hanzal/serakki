import type { z } from "zod";
import { GameClock } from "~/game-time/constant/GameClock";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { Uids } from "../../world/constant/Uids";

/** The exact receiver opens this empty Inventory when the courier reaches it. */
const inventory = {
	uid: Uids.depotInventory,
	title: "Receiving Inventory",
	width: 3,
	height: 1,
	atmosphereUid: Uids.atmosphere,
	board: [],
} satisfies z.input<typeof SpaceSchema>;

/** The outbound Job and the Job it orders run on two consecutive Tick boundaries. */
const steps = 2;
export const TransportProbe = {
	inventory,
	steps,
	deliveryWindow: {
		min: steps * GameClock.MsPerStep,
		max: (steps + 1) * GameClock.MsPerStep,
	},
} as const;
