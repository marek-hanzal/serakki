import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

const pressureConditionFn = (counterUid: string, uid: string) => ({
	uid,
	title: `High ${counterUid} after the clock advances`,
	root: {
		type: "group" as const,
		operator: "and" as const,
		uid,
		title: `High ${counterUid}`,
		children: [
			{
				type: "counter",
				counterUid,
				not: false,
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
});

const influencedItemFn = (base: ItemSchema.Type, initialReserve: number, maximum: number) => ({
	...base,
	counters: [
		{
			uid: "energy",
			title: "Energy",
			min: {
				base: 0,
			},
			max: {
				base: 10,
				influences: [
					{
						uid: "pressure",
						title: "Pressure",
						conditionUid: "pressure",
						modifier: {
							type: "adjustment",
							adjust: maximum - 10,
						},
					},
				],
			},
			initial: 8,
		},
		{
			uid: "reserve",
			title: "Reserve",
			min: {
				base: 0,
			},
			max: {
				base: 10,
				influences: [
					{
						uid: "feedback",
						title: "Energy feedback",
						conditionUid: "feedback",
						modifier: {
							type: "adjustment",
							adjust: -6,
						},
					},
				],
			},
			initial: initialReserve,
		},
		{
			uid: "capacity",
			title: "Capacity",
			min: {
				base: 0,
			},
			max: {
				base: 20,
				influences: [
					{
						uid: "pressure",
						title: "Independent pressure",
						conditionUid: "condition:daytime",
						modifier: {
							type: "adjustment",
							adjust: -1,
						},
					},
				],
			},
			initial: 20,
		},
	],
	conditions: [
		...base.conditions,
		pressureConditionFn("reserve", "pressure"),
		pressureConditionFn("energy", "feedback"),
	],
});

export const createCounterSettlementConfigFn = () => {
	const base = createInteractionTestConfig({
		rule: {
			uid: "interaction:143cd2ad8aa535dcbb4bd3fe",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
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
				...influencedItemFn(base.items.source, 8, 3),

				production: {
					maxQueueSize: 1,
					defaultLineUid: "charge",
					lines: [
						{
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
														counterUid: "reserve",
														delta: 8,
														target: {
															type: "query",
															itemUid: "target",
															distance: "far",
														},
													},
												],
											},
										],
									},
								],
							},
							runtimeMs: {
								base: 0,
							},
							ui: "default",
						},
					],
				},
			},
			target: influencedItemFn(base.items.target, 0, 4),
		},
	});
};
