import type { WeightedOutcomesSchema } from "~/outcome/schema/WeightedOutcomesSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { timeConditions } from "~test/condition/support/timeConditions";

export const queryFn = (itemUid: string, distance = "far") => ({
	selector: {
		type: "item",
		itemUid,
	},
	distance,
});
export const itemFn = (uid: string, fields: Record<string, unknown> = {}) => ({
	ui: "simple-production",
	trigger: "open",
	...timeConditions,
	uid,
	progress: "default",
	title: uid,
	artwork: {
		scale: 0.8,
		materialUid: "art",
	},
	...fields,
});
export const lineFn = (uid: string, fields: Record<string, unknown> = {}) =>
	ProductionLineSchema.parse({
		runtimeMs: 0,
		uid,
		title: uid,
		description: uid,
		input: [],
		...fields,
	});
export const expiryLineFn = (uid: string, outcome: ReturnType<typeof outputFn>) =>
	lineFn(uid, {
		input: [],
		outcome,
	});
export const outputFn = (itemUid: string) =>
	({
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
								subject: "item" as const,
								type: "item",
								placement: "drop",
								itemUid,
								quantity: {
									min: 1,
									max: 1,
								},
							},
						],
					},
				],
			},
		],
	}) satisfies WeightedOutcomesSchema.Type;
export const configFn = (items: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
	GameConfigSchema.parse({
		materials: [
			createTestMaterial("art", "art"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					frames: [],
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
		},
		meta: {
			id: "graph-test",
			title: "Graph test",
			defaultSpaceSize: {
				width: 4,
				height: 2,
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "T",
				title: "T",
				width: 4,
				height: 2,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "T",
			initialSpaceUids: [
				"T",
			],
		},
		items,
		...extra,
	});

/** One compiler-valid world combining independent relation roles on the same item pair. */
export const adversarialConfigFn = () => {
	const exists = {
		type: "range",
		min: 1,
		query: queryFn("B"),
	};
	const absent = {
		type: "range",
		min: 0,
		max: 0,
		query: queryFn("B", "self"),
	};
	const range = {
		type: "range",
		min: 0,
		max: 3,
		query: queryFn("B", "near-close"),
	};
	const mixedOutcome = {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 7,
				available: "blocked",
				roll: [
					{
						chance: 0,
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: "B",
								quantity: {
									min: 2,
									max: 4,
								},
								placement: "random",
								available: "blocked",
							},
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: "T",
								},
								available: "hidden",
							},
							{
								type: "space-reset",
								spaceUid: "T",
								available: "blocked",
							},
							{
								subject: "item" as const,
								type: "item",
								itemUid: "B",
								quantity: {
									min: 1,
									max: 1,
								},
							},
						],
					},
					{
						chance: 1,
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: "B",
								quantity: {
									min: 3,
									max: 3,
								},
							},
						],
					},
				],
			},
			{
				type: "roll",
				weight: 2,
				roll: [
					{
						chance: 1,
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: "B",
								quantity: {
									min: 5,
									max: 8,
								},
							},
						],
					},
				],
			},
		],
	};
	return configFn(
		{
			A: itemFn("A", {
				conditions: [
					...timeConditions.conditions,
					...[
						{
							uid: "available",
							rules: [
								absent,
							],
						},
						{
							uid: "blocked",
							rules: [
								absent,
								exists,
							],
						},
						{
							uid: "visible",
							rules: [
								exists,
							],
						},
						{
							uid: "hidden",
							rules: [
								range,
							],
						},
					].map(({ uid, rules }) => ({
						uid,
						title: uid,
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid,
							title: uid,
							children: rules,
							not: false,
						},
					})),
				],
				interval: [
					{
						uid: "interval",
						intervalMs: 100,
						type: "sequence",
						outcome: [],
					},
					{
						uid: "phase",
						intervalMs: 500,
						type: "sequence",
						outcome: [],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						lineFn("A-L", {
							input: [
								{
									type: "materials",
									query: queryFn("B"),
									quantity: 1,
								},
								{
									type: "materials",
									query: queryFn("B", "close"),
									quantity: 1,
								},
							],
							outcome: mixedOutcome,
						}),
						expiryLineFn("A-expiry", outputFn("B")),
					].map((line) => ({
						...line,
						uid: line.uid,
						runtimeMs: 0,
						ui: "default",
					})),
				},
				interactions: [
					{
						uid: "interaction:e04830cc1ea727fee02771a5",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "B",
						},
						dragged: DirectOutcomePlanSchema.parse({
							type: "roll-set",
							sets: outputFn("B").sets.map((set) => ({
								...set,
								roll: [
									...set.roll,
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
							})),
						}),
					},
					{
						uid: "interaction:fc8c05994609f0ea31c2e446",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "B",
						},
						dragged: {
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
													type: "remove",
												},
											],
										},
									],
								},
							],
						},
						receiver: {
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
													type: "replace",
													itemUid: "D",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction:3e705c72bfe4f3ce3cea30d0",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: {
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
													destination: {
														type: "space",
														spaceUid: "T",
													},
												},
											],
										},
									],
								},
							],
						},
						receiver: DirectOutcomePlanSchema.parse({
							type: "roll-set",
							sets: outputFn("B").sets.map((set) => ({
								...set,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "replace",
												itemUid: "D",
											},
										],
									},
									...set.roll,
								],
							})),
						}),
					},
				],
			}),
			B: itemFn("B", {
				production: {
					maxQueueSize: 1,
					lines: [
						lineFn("B-L", {
							input: [
								{
									type: "materials",
									query: queryFn("C"),
									quantity: 1,
								},
							],
						}),
					].map((line) => ({
						...line,
						uid: line.uid,
						runtimeMs: 0,
						ui: "default",
					})),
				},
			}),
			C: itemFn("C", {
				production: {
					maxQueueSize: 1,
					lines: [
						lineFn("C-L", {
							input: [
								{
									type: "materials",
									query: queryFn("A"),
									quantity: 1,
								},
							],
						}),
					].map((line) => ({
						...line,
						uid: line.uid,
						runtimeMs: 0,
						ui: "default",
					})),
				},
			}),
			D: itemFn("D"),
		},
		{
			spaces: [
				{
					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "T",
					title: "T",
					width: 4,
					height: 2,
					board: [
						{
							itemUid: "A",
							x: 0,
							y: 0,
						},
						{
							itemUid: "B",
							x: 1,
							y: 0,
						},
						{
							itemUid: "B",
							x: 2,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpaceUid: "T",
				initialSpaceUids: [
					"T",
				],
			},
		},
	);
};
