import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { Uids } from "../constant/Uids";
import { itemFn } from "./itemFn";
import { lineFn } from "./lineFn";

type Line = ProductionLineSchema.Type;

/** A workshop pays local Ore and places its finished output on its own or parent Board. */
export const createWorkshopFn = ({
	billetsPerJob,
	shipmentsPerJob,
}: ScenarioSchema.Type["production"]) => {
	const ore: Line["input"] = [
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
	];
	return {
		...itemFn(Uids.producer, "Workshop"),
		ui: "production",
		production: {
			lines: [
				lineFn(Uids.forge, "Forge", ore, [
					{
						type: "item",
						subject: "item",
						itemUid: Uids.billet,
						quantity: {
							min: billetsPerJob,
							max: billetsPerJob,
						},
						placement: "random",
					},
					{
						type: "item",
						subject: "item",
						itemUid: Uids.shipment,
						quantity: {
							min: shipmentsPerJob,
							max: shipmentsPerJob,
						},
						placement: "drop",
						destination: {
							type: "parent",
						},
					},
				]),
				lineFn(Uids.hold, "Paid work", ore, [], 4),
				lineFn(
					Uids.due,
					"Pending shipment",
					ore,
					[
						{
							type: "item",
							subject: "item",
							itemUid: Uids.finished,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							destination: {
								type: "space",
								spaceUid: Uids.outbox,
							},
						},
					],
					2,
				),
				lineFn(
					Uids.refine,
					"Refine",
					[
						{
							type: "materials",
							quantity: 1,
							query: {
								distance: "any",
								selector: {
									type: "group",
									groupUid: Uids.billets,
								},
							},
						},
					],
					[
						{
							type: "item",
							subject: "item",
							itemUid: Uids.finished,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
						},
					],
				),
			],
		},
	} satisfies z.input<ItemSchema>;
};
