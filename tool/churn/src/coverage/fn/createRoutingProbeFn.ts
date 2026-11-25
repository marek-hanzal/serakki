import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";
import { RoutingProbe } from "../constant/RoutingProbe";

/** A stock runner can find stock, wander or dispatch a Billet to a marked cell. */
export const createRoutingProbeFn = () =>
	({
		...itemFn(Uids.routeRunner, "Stock runner"),
		ui: "production",
		conditions: [
			{
				uid: Uids.positionVisible,
				title: "Dispatch window",
				root: {
					type: "time",
					...RoutingProbe.window,
				},
			},
		],
		production: {
			lines: [
				lineFn(
					Uids.routeJob,
					"Go toward stock",
					[],
					[
						{
							type: "move",
							target: {
								type: "group",
								groupUid: Uids.billets,
							},
						},
					],
				),
				{
					...lineFn(
						Uids.positionJob,
						"Dispatch Billet to the stock lane",
						[],
						[
							{
								type: "item",
								subject: "item",
								itemUid: Uids.billet,
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
								target: {
									type: "position",
									spaceUid: Uids.maskedLane,
									...RoutingProbe.anchor,
								},
							},
						],
					),
					visible: Uids.positionVisible,
				},
				lineFn(
					Uids.wanderJob,
					"Take a free step",
					[],
					[
						{
							type: "move",
						},
					],
				),
			],
		},
	}) satisfies z.input<ItemSchema>;
