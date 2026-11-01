import { constantConditions } from "~test/condition/support/constantConditions";
import { configFn, itemFn, lineFn, outputFn, queryFn } from "./fixtures";

/** Same entity/local UIDs deliberately require distinct Item and Space namespaces. */
export const spaceConfigFn = () =>
	configFn(
		{
			T: itemFn("T", {
				conditions: [
					...constantConditions.conditions,
					{
						uid: "gate",
						title: "Item gate",
						ruleSets: [
							{
								ruleSetUid: "gate",
								not: false,
							},
						],
					},
				],
				ruleSets: [
					...constantConditions.ruleSets,
					{
						uid: "gate",
						title: "Item facts",
						rules: [
							{
								type: "constant",
								value: false,
							},
						],
					},
				],
				lines: [
					lineFn("item-line", {
						enable: "gate",
						outcome: outputFn("B"),
					}),
				],
			}),
			B: itemFn("B", {
				counters: [
					{
						uid: "energy",
						name: "energy",
						title: "Energy",
						initial: 5,
						min: 0,
						max: 10,
					},
				],
			}),
		},
		{
			spaces: [
				{
					uid: "T",
					title: "Behavior room",
					atmosphereUid: "atmosphere:default",
					width: 5,
					height: 5,
					board: [],
					mask: [],
					origin: {
						x: 1,
						y: 2,
					},
					conditions: [
						...constantConditions.conditions,
						{
							uid: "gate",
							title: "Space gate",
							ruleSets: [
								{
									ruleSetUid: "gate",
									not: false,
								},
							],
						},
					],
					ruleSets: [
						...constantConditions.ruleSets,
						{
							uid: "gate",
							title: "Space facts",
							rules: [
								{
									type: "counter",
									target: {
										type: "query",
										query: queryFn("B", "any"),
									},
									counterUid: "energy",
									min: 1,
								},
							],
						},
					],
					lines: [
						lineFn("space-line", {
							enable: "gate",
							input: [
								{
									type: "materials",
									query: queryFn("B", "any"),
									mode: "consume",
									quantity: {
										min: 1,
										max: 1,
									},
								},
								{
									type: "counter",
									target: {
										type: "query",
										query: queryFn("B", "any"),
									},
									counterUid: "energy",
									cost: 2,
								},
							],
							outcome: outputFn("B"),
						}),
					],
					reactions: [
						{
							uid: "pulse",
							title: "Room reaction",
							conditionUid: "gate",
							lines: [
								{
									lineUid: "space-line",
									weight: 3,
								},
							],
						},
					],
					interval: {
						intervalMs: 500,
						lines: [
							{
								lineUid: "space-line",
								weight: 5,
							},
						],
					},
					lifetime: {
						durationMs: 1000,
						lines: [
							{
								lineUid: "space-line",
								weight: 7,
							},
						],
					},
				},
			],
		},
	);
