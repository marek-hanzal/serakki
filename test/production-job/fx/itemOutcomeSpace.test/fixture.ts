import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { LineSchema } from "~/production-line/schema/LineSchema";

export const fixtureFn = () => {
	const config = inventoryTestConfigFn();

	config.items.warehouse.conditions.push({
		uid: "condition:warehouse-at-origin",
		title: "Warehouse at the physical source",
		ruleSets: [
			{
				uid: "ruleset:warehouse-at-origin",
				title: "Warehouse at the physical source",
				rules: [
					{
						type: "range",
						min: 1,
						query: {
							distance: "self",
							selector: {
								type: "item",
								itemUid: "warehouse",
							},
						},
						not: false,
					},
				],
				not: false,
			},
		],
	});
	config.spaces![0]!.width = 3;
	config.items.warehouse!.production = {
		maxQueueSize: 1,
		lines: [
			{
				uid: "produce",
				lineUid: "produce",
				runtimeMs: 0,
				default: true,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	config.items.warehouse!.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "produce",
			title: "Produce",
			description: "Produce",
			input: [],
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						...constantOutcomeConditions,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										subject: "item" as const,
										type: "item",
										itemUid: "upgrade",
										quantity: {
											min: 1,
											max: 1,
										},
										...constantOutcomeConditions,
									},
									{
										subject: "item" as const,
										type: "item",
										itemUid: "token",
										destination: {
											type: "space",
											spaceUid: "room",
										},
										quantity: {
											min: 2,
											max: 2,
										},
										...constantOutcomeConditions,
									},
								],
							},
						],
					},
				],
			},
		}),
	];
	const state = inventoryStateFn([
		{
			id: "first",
			itemUid: "warehouse",
			x: 0,
		},
	]);
	state.spaceUidByInstance = {
		...state.spaceUidByInstance,
		[readSpaceInstanceIdFn({
			spaceUid: "room",
		})]: "room",
	};
	for (const x of [
		0,
		2,
	])
		state.items.push({
			id: `blocker:${x}`,
			itemUid: "upgrade",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
				}),
				position: {
					x,
					y: 0,
				},
			},
		});
	return {
		config,
		state,
	};
};
