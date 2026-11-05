import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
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
export const lineFn = (uid: string, fields: Record<string, unknown> = {}) => ({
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
export const outputFn = (itemUid: string) => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			roll: [
				{
					chance: 1,
					outcome: [
						{
							subject: "item" as const,
							type: "item",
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
});
export const configFn = (items: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
	GameConfigSchema.parse({
		materials: [
			createTestMaterial("art", "art"),
		],
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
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
			board: {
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

				lifetime: {
					durationMs: 500,
				},
				interval: {
					intervalMs: 100,
				},
				production: {
					maxQueueSize: 1,
					lines: [
						lineFn("A-L", {
							input: [
								{
									type: "materials",
									query: queryFn("B"),
									mode: "consume",
									quantity: 1,
								},
								{
									type: "materials",
									query: queryFn("B", "close"),
									mode: "reserve",
									quantity: 1,
								},
							],
							outcome: mixedOutcome,
						}),
						expiryLineFn("A-expiry", outputFn("B")),
					].map((line) => ({
						uid: line.uid,
						line,
						runtimeMs: 0,
						default: false,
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
						dragged: [
							{
								line: {
									uid: "interaction-line:e04830cc1ea727fee02771a5:dragged",
									title: "dragged Apply/Receive",
									input: [],
									outcome: OutcomePlanSchema.parse({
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
								weight: 1,
							},
						],
					},
					{
						uid: "interaction:fc8c05994609f0ea31c2e446",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "B",
						},
						dragged: [
							{
								line: {
									uid: "interaction-line:fc8c05994609f0ea31c2e446:dragged",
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
																type: "remove",
															},
														],
													},
												],
											},
										],
									},
								},
								weight: 1,
							},
						],
						receiver: [
							{
								line: {
									uid: "interaction-line:fc8c05994609f0ea31c2e446:target",
									title: "target Apply/Receive",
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
								weight: 1,
							},
						],
					},
					{
						uid: "interaction:3e705c72bfe4f3ce3cea30d0",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: [
							{
								line: {
									uid: "interaction-line:3e705c72bfe4f3ce3cea30d0:dragged",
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
								},
								weight: 1,
							},
						],
						receiver: [
							{
								line: {
									uid: "interaction-line:3e705c72bfe4f3ce3cea30d0:target",
									title: "target Apply/Receive",
									input: [],
									outcome: OutcomePlanSchema.parse({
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
								weight: 1,
							},
						],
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
						uid: line.uid,
						line,
						runtimeMs: 0,
						default: false,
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
						uid: line.uid,
						line,
						runtimeMs: 0,
						default: false,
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
