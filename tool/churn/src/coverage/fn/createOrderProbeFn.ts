import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";

/** A dispatch needs two idle workshops with local stock. Each accepts at most one Order. */
export const createOrderProbeFn = () => {
	const order = {
		type: "order",
		target: {
			type: "query",
			itemUid: Uids.orderWorkshop,
			distance: "far",
		},
		productionUid: Uids.orderWorkLine,
	} satisfies z.input<typeof OrderOutcomeSchema>;
	return [
		{
			...itemFn(Uids.orderDispatcher, "Dispatch two workshops"),
			production: {
				lines: [
					lineFn(
						Uids.orderDispatchLine,
						"Dispatch",
						[],
						[
							order,
							order,
						],
					),
				],
			},
		},
		{
			...itemFn(Uids.orderWorkshop, "Workshop taking Orders"),
			counters: [
				{
					uid: Uids.contactCounter,
					initial: 0,
					min: 0,
					max: 2,
				},
			],
			production: {
				lines: [
					lineFn(
						Uids.orderWorkLine,
						"Process one adjacent billet",
						[
							{
								type: "materials",
								quantity: 1,
								query: {
									distance: "close",
									selector: {
										type: "item",
										itemUid: Uids.billet,
									},
								},
							},
						],
						[
							{
								type: "counter",
								counterUid: Uids.contactCounter,
								delta: 1,
							},
						],
						0,
					),
				],
			},
		},
	] satisfies z.input<ItemSchema>[];
};
