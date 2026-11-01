import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";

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
			name: "energy",
			title: "Energy",
			min: 0,
			max: 10,
			initial,
			influences: [
				"pressure",
			],
		},
	],
	ruleSets: [
		...base.ruleSets,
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
		},
	],
	conditions: [
		...base.conditions,
		{
			uid: "pressure",
			title: "Other Item has energy",
			ruleSets: [
				{
					ruleSetUid: "pressure",
					not: false,
				},
			],
		},
	],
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
});

export const createCounterSettlementConfigFn = () => {
	const base = createMergeTestConfig({
		lines: [
			{
				uid: "merge-line:143cd2ad8aa535dcbb4bd3fe:dragged",
				title: "dragged Merge",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: [
					{
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								type: "guaranteed",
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
		],
		rule: {
			uid: "merge:143cd2ad8aa535dcbb4bd3fe",
			on: "dragged" as const,
			first: "target",
			target: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "merge-line:143cd2ad8aa535dcbb4bd3fe:dragged",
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
						outcome: [
							{
								weight: 1,
								...constantOutcomeConditions,
								roll: [
									{
										type: "guaranteed",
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
