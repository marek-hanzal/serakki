import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

const influencedItemFn = (
	base: ItemSchema.Type,
	otherUid: string,
	initial: number,
	maximum: number,
) => ({
	...base,
	counters: [
		{
			uid: "energy",
			title: "Energy",
			min: 0,
			max: 10,
			initial,
			influences: [
				{
					uid: "pressure",
					title: "Pressure",
					conditionUid: "pressure",
					modifier: {
						type: "counter-adjustment",
						bound: "max",
						adjust: maximum - 10,
					},
				},
			],
		},
		{
			uid: "capacity",
			title: "Capacity",
			min: 0,
			max: 20,
			initial: 20,
			influences: [
				{
					uid: "pressure",
					title: "Independent pressure",
					conditionUid: "condition:daytime",
					modifier: {
						type: "counter-adjustment",
						bound: "max",
						adjust: -1,
					},
				},
			],
		},
	],
	conditions: [
		...base.conditions,
		{
			uid: "pressure",
			title: "Other Item has energy",
			ruleSets: [
				{
					uid: "pressure",
					title: "Other Item has energy after the clock advances",
					rules: [
						{
							type: "counter",
							counterUid: "energy",
							not: false,
							target: {
								type: "query",
								query: {
									selector: {
										type: "item",
										itemUid: otherUid,
									},
									distance: "far",
								},
							},
							min: 5,
							minInclusive: false,
							maxInclusive: true,
						},
						{
							type: "time",
							min: 720.0375,
							max: 1439,
							not: false,
						},
					],
					not: false,
				},
			],
		},
	],
});

export const createCounterSettlementConfigFn = () => {
	const base = createInteractionTestConfig({
		lines: [
			{
				uid: "interaction-line:143cd2ad8aa535dcbb4bd3fe:dragged",
				title: "dragged Apply/Receive",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "item",
											subject: "self",
											placement: "drop",
										},
									],
								},
							],
						},
					],
				},
			},
		],
		rule: {
			uid: "interaction:143cd2ad8aa535dcbb4bd3fe",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "interaction-line:143cd2ad8aa535dcbb4bd3fe:dragged",
					weight: 1,
				},
			],
		},
	});
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...influencedItemFn(base.items.source, "target", 8, 3),
				lines: [],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "charge",
							line: {
								uid: "charge",
								title: "Charge the other Item",
								input: [],
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "counter",
															counterUid: "energy",
															operation: "add",
															amount: 8,
															target: {
																type: "query",
																query: {
																	selector: {
																		type: "item",
																		itemUid: "target",
																	},
																	distance: "far",
																},
															},
														},
													],
												},
											],
										},
									],
								},
							},
							runtimeMs: 0,
							default: true,
							ui: "default",
						},
					],
				},
			},
			target: influencedItemFn(base.items.target, "source", 0, 4),
		},
	});
};
