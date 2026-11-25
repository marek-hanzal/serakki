import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";
import { TransportProbe } from "../constant/TransportProbe";

/** The courier enters the receiver's Inventory and orders its own delivery and return. */
export const createTransportProbeFn = () =>
	[
		{
			...itemFn(Uids.courier, "Inventory courier"),
			counters: [
				{
					uid: Uids.courierSeal,
					initial: 7,
					min: 0,
					max: 9,
				},
			],
			conditions: [
				{
					uid: Uids.courierDelivery,
					title: "The depot is ready for unloading",
					root: {
						type: "time",
						...TransportProbe.deliveryWindow,
					},
				},
			],
			production: {
				lines: [
					lineFn(
						Uids.courierMove,
						"Reach the receiving depot",
						[],
						[
							{
								type: "counter",
								counterUid: Uids.courierSeal,
								delta: 1,
							},
							{
								type: "move",
								target: {
									type: "item",
									itemUid: Uids.depot,
								},
							},
						],
					),
					lineFn(
						Uids.courierReturn,
						"Leave the cargo and return",
						[],
						[
							{
								type: "item",
								subject: "item",
								available: Uids.courierDelivery,
								itemUid: Uids.billet,
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
							},
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: "previous",
							},
						],
						0,
					),
				],
			},
			interactions: [
				{
					uid: Uids.courierContact,
					on: "apply",
					selector: {
						type: "item",
						itemUid: Uids.depot,
					},
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: {
									type: "inventory",
									spaceUid: Uids.depotInventory,
									owner: "interaction-target",
								},
							},
							{
								type: "order",
								target: {
									type: "self",
								},
								productionUid: Uids.courierReturn,
							},
						],
					},
				},
			],
		},
		itemFn(Uids.depot, "Receiving depot"),
	] satisfies readonly z.input<ItemSchema>[];
