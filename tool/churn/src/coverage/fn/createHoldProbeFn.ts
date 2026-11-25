import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";

/** An ordinary workshop can be dragged while its paid Job and clock are due. */
export const createHoldProbeFn = () =>
	({
		...itemFn(Uids.heldWorkshop, "Movable workshop"),
		ui: "production",
		counters: [
			{
				uid: Uids.holdWorkCounter,
				initial: 0,
				min: 0,
			},
			{
				uid: Uids.holdPulseCounter,
				initial: 0,
				min: 0,
			},
		],
		interval: [
			{
				uid: Uids.holdPulse,
				intervalMs: 150,
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: Uids.holdPulseCounter,
						delta: 1,
					},
				],
			},
		],
		production: {
			lines: [
				lineFn(
					Uids.holdWork,
					"Pay Ore and finish",
					[
						{
							type: "materials",
							quantity: 1,
							query: {
								distance: "any",
								selector: {
									type: "item",
									itemUid: Uids.ore,
								},
							},
						},
					],
					[
						{
							type: "counter",
							counterUid: Uids.holdWorkCounter,
							delta: 1,
						},
					],
				),
			],
		},
	}) satisfies z.input<ItemSchema>;
