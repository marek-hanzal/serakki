import type { z } from "zod";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import type { WeightedOutcomesSchema } from "~/outcome/schema/WeightedOutcomesSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { timeConditions } from "~test/condition/support/timeConditions";

export const queryFn = (itemUid: number, distance = "far") => ({
	selector: {
		type: "item",
		itemUid,
	},
	distance,
});
export const itemFn = (uid: number, fields: Record<string, unknown> = {}) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions({
		daytime: 100000 + uid * 4,
		daytimeRuleSet: 100001 + uid * 4,
		nighttime: 100002 + uid * 4,
		nighttimeRuleSet: 100003 + uid * 4,
	}),
	uid,
	title: String(uid),
	artwork: {
		scale: 0.8,
		materialUid: 901,
	},
	...fields,
});
export const lineFn = (uid: number, fields: Record<string, unknown> = {}) =>
	ProductionLineSchema.parse({
		outcome: {
			type: "sequence",
			outcome: [],
		},
		runtimeMs: 0,
		uid,
		title: String(uid),
		description: String(uid),
		input: [],
		...fields,
	});
export const expiryLineFn = (uid: number, outcome: ReturnType<typeof outputFn>) =>
	lineFn(uid, {
		input: [],
		outcome,
	});
export const outputFn = (itemUid: number) =>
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
	}) satisfies z.infer<typeof WeightedOutcomesSchema>;
export const configFn = (items: Record<number, unknown>, extra: Record<string, unknown> = {}) =>
	GameConfigSchema.parse({
		materials: [
			createTestMaterial(901, 902, "art"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: 701,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: 903,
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
				atmosphereUid: 701,
				mask: [],
				uid: 201,
				title: "T",
				width: 4,
				height: 2,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: 201,
			initialSpaceUids: [
				201,
			],
		},
		items,
		counters: [],
		groups: [],
		...extra,
	});

/** One compiler-valid world combining independent relation roles on the same item pair. */
export const adversarialConfigFn = () => {
	const exists = {
		type: "range",
		min: 1,
		query: queryFn(102),
	};
	const absent = {
		type: "range",
		min: 0,
		max: 0,
		query: queryFn(102, "self"),
	};
	const range = {
		type: "range",
		min: 0,
		max: 3,
		query: queryFn(102, "near-close"),
	};
	const mixedOutcome = {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 7,
				available: 2002,
				roll: [
					{
						chance: 0,
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: 102,
								quantity: {
									min: 2,
									max: 4,
								},
								placement: "random",
								available: 2002,
							},
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: 201,
								},
								available: 2011,
							},
							{
								type: "space-reset",
								spaceUid: 201,
								available: 2002,
							},
							{
								subject: "item" as const,
								type: "item",
								itemUid: 102,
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
								itemUid: 102,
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
								itemUid: 102,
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
			101: itemFn(101, {
				title: "A",
				conditions: [
					...timeConditions({
						daytime: 100404,
						daytimeRuleSet: 100405,
						nighttime: 100406,
						nighttimeRuleSet: 100407,
					}).conditions,
					...[
						{
							uid: 2001,
							title: "available",
							rules: [
								absent,
							],
						},
						{
							uid: 2002,
							title: "blocked",
							rules: [
								absent,
								exists,
							],
						},
						{
							uid: 2019,
							title: "visible",
							rules: [
								exists,
							],
						},
						{
							uid: 2011,
							title: "hidden",
							rules: [
								range,
							],
						},
					].map(({ uid, title, rules }) => ({
						uid,
						title,
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: uid + 1000,
							title,
							children: rules,
							not: false,
						},
					})),
				],
				interval: [
					{
						uid: 801,
						intervalMs: 100,
						type: "sequence",
						outcome: [],
					},
					{
						uid: 802,
						intervalMs: 500,
						type: "sequence",
						outcome: [],
					},
				],
				production: {
					lines: [
						lineFn(501, {
							title: "A-L",
							description: "A-L",
							input: [
								{
									type: "materials",
									query: queryFn(102),
									quantity: 1,
								},
								{
									type: "materials",
									query: queryFn(102, "close"),
									quantity: 1,
								},
							],
							outcome: mixedOutcome,
						}),
						{
							...expiryLineFn(502, outputFn(102)),
							title: "A-expiry",
							description: "A-expiry",
						},
					].map((line) => ({
						...line,
						uid: line.uid,
						runtimeMs: 0,
						ui: "default",
					})),
				},
				interactions: [
					{
						uid: 4011,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: 102,
						},
						dragged: InteractionBranchSchema.parse({
							type: "roll-set",
							sets: outputFn(102).sets.map((set) => ({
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
						uid: 4014,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: 102,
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
													itemUid: 104,
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: 4002,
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
														spaceUid: 201,
													},
												},
											],
										},
									],
								},
							],
						},
						receiver: InteractionBranchSchema.parse({
							type: "roll-set",
							sets: outputFn(102).sets.map((set) => ({
								...set,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "replace",
												itemUid: 104,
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
			102: itemFn(102, {
				title: "B",
				production: {
					lines: [
						lineFn(504, {
							title: "B-L",
							description: "B-L",
							input: [
								{
									type: "materials",
									query: queryFn(103),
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
			103: itemFn(103, {
				title: "C",
				production: {
					lines: [
						lineFn(506, {
							title: "C-L",
							description: "C-L",
							input: [
								{
									type: "materials",
									query: queryFn(101),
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
			104: itemFn(104, {
				title: "D",
			}),
		},
		{
			spaces: [
				{
					atmosphereUid: 701,
					mask: [],
					uid: 201,
					title: "T",
					width: 4,
					height: 2,
					board: [
						{
							itemUid: 101,
							x: 0,
							y: 0,
						},
						{
							itemUid: 102,
							x: 1,
							y: 0,
						},
						{
							itemUid: 102,
							x: 2,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpaceUid: 201,
				initialSpaceUids: [
					201,
				],
			},
		},
	);
};
