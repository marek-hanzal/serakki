import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";

const payFn = (itemUid: number, distance: DistanceSchema.Type) => ({
	type: "materials" as const,
	quantity: 1,
	query: {
		distance,
		selector: {
			type: "item" as const,
			itemUid,
		},
	},
});

/** Receive can order work before the incoming branch, even when payment retires the incoming Item. */
export const createReceiveProbeFn = () => {
	const hits = {
		uid: Uids.receiveCounter,
		initial: 0,
		min: 0,
		max: 2,
	};
	const record = {
		type: "counter" as const,
		counterUid: Uids.receiveCounter,
		delta: 1,
	};
	return [
		{
			...itemFn(Uids.receiveMover, "Courier accepted as material"),
			counters: [
				hits,
			],
			production: {
				lines: [
					lineFn(
						Uids.receiveMoveLine,
						"Approach the receiver",
						[
							payFn(Uids.ore, "any"),
						],
						[
							{
								type: "move",
								target: {
									type: "item",
									itemUid: Uids.receiveTarget,
								},
							},
						],
					),
				],
			},
		},
		{
			...itemFn(Uids.receiveTarget, "Workshop receiving couriers"),
			counters: [
				hits,
			],
			production: {
				lines: [
					lineFn(
						Uids.receiveWorkLine,
						"Process one courier",
						[
							payFn(Uids.receiveMover, "close"),
						],
						[
							record,
						],
					),
				],
			},
			interactions: [
				{
					uid: Uids.receiveRule,
					on: "receive",
					selector: {
						type: "item",
						itemUid: Uids.receiveMover,
					},
					receiver: {
						type: "sequence",
						outcome: [
							{
								type: "order",
								productionUid: Uids.receiveWorkLine,
								target: {
									type: "self",
								},
							},
						],
					},
					dragged: {
						type: "sequence",
						outcome: [
							record,
						],
					},
				},
			],
		},
	] satisfies z.input<ItemSchema>[];
};
