import type { z } from "zod";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { Uids } from "../../world/constant/Uids";

/** A Wander can step along the upper row. The lower left spur is separated by a disabled side. */
const space = {
	uid: Uids.maskedLane,
	title: "Stock lane with a lower spur",
	width: 4,
	height: 2,
	mask: [
		{
			x: 1,
			y: 1,
		},
		{
			x: 2,
			y: 1,
		},
		{
			x: 3,
			y: 1,
		},
	],
	atmosphereUid: Uids.atmosphere,
	board: [],
} satisfies z.input<typeof SpaceSchema>;

export const RoutingProbe = {
	space,
	anchor: {
		x: 3,
		y: 1,
	},
	window: {
		min: 10,
		max: 20,
	},
} as const;
