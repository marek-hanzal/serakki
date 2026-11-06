import { timeConditions } from "~test/condition/support/timeConditions";
import { configFn, itemFn, lineFn, outputFn, queryFn } from "./fixtures";

/** Same entity/local UIDs deliberately require distinct Item and Space namespaces. */
export const spaceConfigFn = () =>
	configFn(
		{
			T: itemFn("T", {
				conditions: [
					...timeConditions.conditions,
					{
						uid: "gate",
						title: "Item gate",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: "gate",
							title: "Item facts",
							children: [
								{
									type: "time",
									min: 600,
									max: 900,
									not: true,
								},
							],
							not: false,
						},
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						lineFn("item-line", {
							outcome: outputFn("B"),
						}),
					].map((line) => ({
						...line,
						uid: line.uid,
						runtimeMs: {
							base: 0,
						},
						ui: "default",
					})),
				},
			}),
			B: itemFn("B", {
				counters: [
					{
						uid: "energy",
						title: "Energy",
						initial: 5,
						min: {
							base: 0,
						},
						max: {
							base: 10,
						},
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
						...timeConditions.conditions,
						{
							uid: "gate",
							title: "Space gate",
							root: {
								type: "group" as const,
								operator: "and" as const,
								uid: "gate",
								title: "Space facts",
								children: [
									{
										type: "counter",
										target: {
											type: "query",
											itemUid: "B",
											distance: "any",
										},
										counterUid: "energy",
										min: 1,
									},
								],
								not: false,
							},
						},
					],

					reactions: [
						{
							uid: "pulse",
							title: "Room reaction",
							conditionUid: "gate",
							lines: [
								{
									...lineFn("space-line", {
										input: [
											{
												type: "materials",
												query: queryFn("B", "any"),
												mode: "consume",
												quantity: 1,
											},
											{
												type: "counter",
												target: {
													type: "query",
													itemUid: "B",
													distance: "any",
												},
												counterUid: "energy",
												cost: 2,
											},
										],
										outcome: outputFn("B"),
									}),
									available: "gate",
									weight: 3,
								},
							],
						},
					],
					interval: {
						intervalMs: 500,
						lines: [
							{
								...lineFn("space-line:interval", {
									input: [
										{
											type: "materials",
											query: queryFn("B", "any"),
											mode: "consume",
											quantity: 1,
										},
										{
											type: "counter",
											target: {
												type: "query",
												itemUid: "B",
												distance: "any",
											},
											counterUid: "energy",
											cost: 2,
										},
									],
									outcome: outputFn("B"),
								}),
								available: "gate",
								weight: 5,
							},
						],
					},
					lifetime: {
						durationMs: 1000,
						lines: [
							{
								...lineFn("space-line:lifetime:2", {
									input: [
										{
											type: "materials",
											query: queryFn("B", "any"),
											mode: "consume",
											quantity: 1,
										},
										{
											type: "counter",
											target: {
												type: "query",
												itemUid: "B",
												distance: "any",
											},
											counterUid: "energy",
											cost: 2,
										},
									],
									outcome: outputFn("B"),
								}),
								available: "gate",
								weight: 7,
							},
						],
					},
				},
			],
		},
	);
