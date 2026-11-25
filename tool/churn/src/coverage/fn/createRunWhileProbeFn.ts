import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";

/** Paid work takes two eligible Ticks. Its reusable tool has its own Move Jobs. */
export const createRunWhileProbeFn = () =>
	[
		{
			...itemFn(Uids.runWhileWorker, "Workstation with a movable tool"),
			counters: [
				{
					uid: Uids.contactCounter,
					initial: 0,
					min: 0,
					max: 2,
				},
			],
			conditions: [
				{
					uid: Uids.runWhileCondition,
					title: "Tool stays one cell away",
					root: {
						type: "range",
						min: 1,
						query: {
							distance: "close",
							selector: {
								type: "item",
								itemUid: Uids.runWhileTool,
							},
						},
					},
				},
			],
			production: {
				lines: [
					{
						...lineFn(
							Uids.runWhileWork,
							"Work while the tool is close",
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
									counterUid: Uids.contactCounter,
									delta: 1,
								},
							],
							2,
						),
						runWhile: Uids.runWhileCondition,
					},
				],
			},
		},
		{
			...itemFn(Uids.runWhileTool, "Movable tool"),
			production: {
				lines: [
					lineFn(
						Uids.runWhileGo,
						"Move away from the workstation",
						[],
						[
							{
								type: "move",
								target: {
									type: "item",
									itemUid: Uids.target,
								},
							},
						],
					),
					lineFn(
						Uids.runWhileReturn,
						"Return to the workstation",
						[],
						[
							{
								type: "move",
								target: {
									type: "item",
									itemUid: Uids.runWhileWorker,
								},
							},
						],
					),
				],
			},
		},
	] satisfies z.input<ItemSchema>[];
