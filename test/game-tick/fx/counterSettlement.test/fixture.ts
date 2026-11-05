import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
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
					conditionUid: "condition:always",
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
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "item",
											subject: "self",
											placement: "drop",
											enable: "condition:always",
											disable: "condition:never",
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
				lines: [
					{
						uid: "charge",
						title: "Charge the other Item",
						input: [],
						...constantLineConditions,
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "counter",
													counterUid: "energy",
													operation: "add",
													amount: 8,
													...constantOutcomeConditions,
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
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "charge",
							lineUid: "charge",
							runtimeMs: 0,
							default: true,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			target: influencedItemFn(base.items.target, "source", 0, 4),
		},
	});
};
