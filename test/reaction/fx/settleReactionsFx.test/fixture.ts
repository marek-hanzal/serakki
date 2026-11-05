import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

export const outcomeTableFn = (
	outcome: [
		OutcomeSchema.Type,
		...OutcomeSchema.Type[],
	],
): OutcomePlanSchema.Type => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			weight: 1,
			roll: [
				{
					chance: 1,
					outcome,
				},
			],
		},
	],
});

export const addCounterFn = (counterUid: string, amount = 1): OutcomeSchema.Type => ({
	type: "counter",
	target: {
		type: "self",
	},
	counterUid,
	operation: "add",
	amount,
});

export const conditionFn = (rule: RuleSchema.Type, uid = "sensor") => ({
	condition: {
		uid,
		title: uid,
		root: {
			type: "group" as const,
			operator: "and" as const,
			uid,
			title: uid,
			not: false,
			children: [
				rule,
			],
		},
	},
});

export const counterRuleFn = (counterUid: string, min: number, max?: number) =>
	({
		type: "counter",
		target: {
			type: "self",
		},
		counterUid,
		min,
		max,
		minInclusive: true,
		maxInclusive: true,
		not: false,
	}) satisfies RuleSchema.Type;

export const createReactionConfigFn = ({
	source = {},
	target = {},
	result = {},
	width = 8,
	height = 2,
}: {
	source?: Partial<ItemSchema.Type>;
	target?: Partial<ItemSchema.Type>;
	result?: Partial<ItemSchema.Type>;
	width?: number;
	height?: number;
} = {}) => {
	const base = createInteractionTestConfig({
		board: {
			width,
			height,
		},
		rule: {
			uid: "interaction:1910a1f251d920c999ff143a",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					line: {
						uid: "interaction-line:1910a1f251d920c999ff143a:dragged",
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
					weight: 1,
				},
			],
		},
	});
	const sensor = conditionFn({
		type: "range",
		min: 1,
		not: false,
		query: {
			selector: {
				type: "item",
				itemUid: "target",
			},
			distance: "close",
		},
	});
	const actor = {
		...base.items.source,
		interactions: undefined,
		counters: [
			{
				uid: "hits",
				title: "Hits",
				initial: 0,
				min: 0,
			},
			{
				uid: "energy",
				title: "Energy",
				initial: 10,
				min: 0,
				max: 10,
			},
			{
				uid: "gate",
				title: "Gate",
				initial: 1,
				min: 0,
				max: 1,
			},
		],
		conditions: [
			...timeConditions.conditions,
			sensor.condition,
		],

		reactions: [
			{
				uid: "watch",
				title: "Watch",
				conditionUid: "sensor",
				lines: [
					{
						line: {
							uid: "react",
							title: "React",
							input: [],
							outcome: outcomeTableFn([
								addCounterFn("hits"),
							]),
						},
						weight: 1,
					},
				],
			},
		],
	} satisfies ItemSchema.Type;
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...actor,
				...source,
			},
			target: {
				...base.items.target,
				...target,
			},
			result: {
				...base.items.result,
				...result,
			},
		},
	});
};

export const locationFn = (x: number, y = 0, spaceUid = "home") => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid,
	}),
	position: {
		x,
		y,
	},
});

export const addRuntimeItemFx = Effect.fn("addRuntimeItemFx")(function* (
	runtime: RuntimeSchema.Type,
	id: string,
	itemUid: string,
	x: number,
) {
	const item = yield* resolveItemFx({
		itemUid,
	});
	const created = yield* createRuntimeItemFx({
		id,
		item,
		location: locationFn(x),
	});
	return {
		...runtime,
		items: [
			...runtime.items,
			created,
		],
	};
});

export const setCounterFn = (
	runtime: RuntimeSchema.Type,
	id: string,
	counterUid: string,
	value: number,
) => ({
	...runtime,
	items: runtime.items.map((item) =>
		item.id !== id
			? item
			: {
					...item,
					counters: {
						...item.counters,
						[counterUid]: {
							...item.counters?.[counterUid],
							value,
						},
					},
				},
	),
});

export const valueFn = (runtime: RuntimeSchema.Type, id: string, counterUid = "hits") =>
	runtime.items.find((item) => item.id === id)?.counters?.[counterUid]?.value;

export const createReactionChanceConfigFn = () => {
	const base = createReactionConfigFn();
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...base.items.source,
				reactions: [
					{
						uid: "watch",
						title: "Watch",
						conditionUid: "condition:daytime",
						lines: [
							{
								line: {
									uid: "react",
									title: "Reshape",
									input: [],
									outcome: {
										type: "roll-set",
										sets: [
											{
												type: "roll",
												weight: 1,
												roll: [
													{
														chance: 0.5,
														outcome: [
															{
																subject: "item" as const,
																type: "item",
																itemUid: "output",
																quantity: {
																	min: 1,
																	max: 1,
																},
																placement: "drop",
																destination: {
																	type: "space",
																	spaceUid: "home",
																},
																position: {
																	x: 0,
																	y: 0,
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
					},
				],
			},
			output: {
				...base.items.output,
				interactions: [
					{
						uid: "interaction:afeaeaa6d49eb1e34a40c33f",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "source",
						},
						dragged: [
							{
								line: {
									uid: "interaction-line:afeaeaa6d49eb1e34a40c33f:dragged",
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
									uid: "interaction-line:afeaeaa6d49eb1e34a40c33f:target",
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
																itemUid: "source",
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
				],
			},
		},
	});
};

export const createReactionInputsConfigFn = () => {
	const sensor = conditionFn(counterRuleFn("gate", 1));
	const config = createReactionConfigFn({
		source: {
			conditions: [
				...timeConditions.conditions,
				sensor.condition,
			],
		},
	});
	const owner = config.items.source;
	return GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			source: {
				...owner,
				reactions: [
					{
						uid: "watch",
						title: "Watch",
						conditionUid: "sensor",
						lines: [
							{
								line: {
									uid: "react",
									title: "React",
									input: [
										{
											type: "counter",
											target: {
												type: "self",
											},
											counterUid: "energy",
											cost: 3,
										},
										{
											type: "materials",
											mode: "consume",
											quantity: 1,
											query: {
												selector: {
													type: "item",
													itemUid: "target",
												},
												distance: "any",
											},
										},
										{
											type: "materials",
											mode: "reserve",
											quantity: 1,
											query: {
												selector: {
													type: "item",
													itemUid: "target",
												},
												distance: "close",
											},
										},
									],
									outcome: outcomeTableFn([
										addCounterFn("hits"),
									]),
								},
								weight: 1,
							},
							{
								line: {
									uid: "unaffordable",
									title: "Unaffordable alternative",
									input: [
										{
											type: "counter",
											target: {
												type: "self",
											},
											counterUid: "energy",
											cost: 11,
										},
									],
									outcome: outcomeTableFn([
										addCounterFn("hits", 99),
									]),
								},
								weight: 999,
							},
						],
					},
				],
			},
		},
	});
};

export const createReactionBlockedConfigFn = () => {
	const config = createReactionConfigFn({
		width: 3,
		height: 1,
		source: {
			reactions: [
				{
					uid: "watch",
					title: "Watch",
					conditionUid: "condition:daytime",
					lines: [
						{
							line: {
								uid: "react",
								title: "React",
								input: [
									{
										type: "counter",
										target: {
											type: "self",
										},
										counterUid: "energy",
										cost: 3,
									},
									{
										type: "materials",
										mode: "consume",
										quantity: 1,
										query: {
											selector: {
												type: "item",
												itemUid: "target",
											},
											distance: "any",
										},
									},
								],
								outcome: outcomeTableFn([
									addCounterFn("hits"),
									{
										subject: "item" as const,
										type: "item",
										itemUid: "output",
										placement: "drop",
										quantity: {
											min: 2,
											max: 2,
										},
									},
								]),
							},
							weight: 1,
						},
					],
				},
			],
		},
	});
	const owner = config.items.source;
	return GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			source: {
				...owner,
				reactions: [
					{
						uid: "watch",
						title: "Watch",
						conditionUid: "condition:daytime",
						lines: [
							{
								line: {
									...{
										uid: "react",
										title: "React",
										input: [
											{
												type: "counter",
												target: {
													type: "self",
												},
												counterUid: "energy",
												cost: 3,
											},
											{
												type: "materials",
												mode: "consume",
												quantity: 1,
												query: {
													selector: {
														type: "item",
														itemUid: "target",
													},
													distance: "any",
												},
											},
										],
										outcome: outcomeTableFn([
											addCounterFn("hits"),
											{
												subject: "item" as const,
												type: "item",
												itemUid: "output",
												placement: "drop",
												quantity: {
													min: 2,
													max: 2,
												},
											},
										]),
									},
									uid: "react:watch",
								},
								weight: 999,
							},
							{
								line: {
									uid: "safe",
									title: "Safe alternative",
									input: [],
								},
								weight: 1,
							},
						],
					},
				],
			},
		},
	});
};

export const createReactionCycleConfigFn = () => {
	const low = conditionFn(counterRuleFn("energy", 0, 0), "low");
	const high = conditionFn(counterRuleFn("energy", 1), "high");
	return createReactionConfigFn({
		source: {
			counters: [
				{
					uid: "energy",
					title: "Energy",
					initial: 0,
					min: 0,
					max: 1,
				},
			],
			conditions: [
				...timeConditions.conditions,
				low.condition,
				high.condition,
			],

			reactions: [
				{
					uid: "up",
					title: "Up",
					conditionUid: "low",
					lines: [
						{
							line: {
								uid: "up",
								title: "Up",
								input: [],
								outcome: outcomeTableFn([
									addCounterFn("energy"),
								]),
							},
							weight: 1,
						},
					],
				},
				{
					uid: "down",
					title: "Down",
					conditionUid: "high",
					lines: [
						{
							line: {
								uid: "down",
								title: "Down",
								input: [],
								outcome: outcomeTableFn([
									{
										...addCounterFn("energy"),
										type: "counter",
										target: {
											type: "self",
										},
										counterUid: "energy",
										operation: "subtract",
										amount: 1,
									},
								]),
							},
							weight: 1,
						},
					],
				},
			],
		},
	});
};

export const createTickReactionConfigFn = () => {
	const actor = createReactionConfigFn().items.source;
	const active = conditionFn(counterRuleFn("energy", 1));
	const targetActive = conditionFn({
		...counterRuleFn("energy", 1),
		target: {
			type: "query",
			query: {
				selector: {
					type: "item",
					itemUid: "target",
				},
				distance: "self",
			},
		},
	});
	const empty = conditionFn(counterRuleFn("energy", 0, 0));
	const config = createReactionConfigFn({
		source: {
			...actor,
			counters: actor.counters?.map((counter) => ({
				...counter,
				initial: 0,
			})),
			conditions: [
				...timeConditions.conditions,
				active.condition,
			],
			reactions: (actor.reactions ?? []).map((reaction) => ({
				...reaction,
				lines: reaction.lines.map((candidate) => ({
					...candidate,
					line: {
						uid: "react",
						title: "React",
						input: [],
						outcome: outcomeTableFn([
							addCounterFn("hits"),
							{
								type: "counter",
								counterUid: "energy",
								amount: 1,
								operation: "add",
								target: {
									type: "query",
									query: {
										selector: {
											type: "item",
											itemUid: "target",
										},
										distance: "any",
									},
								},
							},
						]),
					},
				})),
			})),
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "charge",
						line: {
							uid: "charge",
							title: "Charge",
							input: [],
							outcome: outcomeTableFn([
								addCounterFn("energy"),
							]),
						},
						runtimeMs: 0,
						default: true,
						ui: "default",
					},
				],
			},
		},
		target: {
			...actor,
			uid: "target",
			counters: actor.counters?.map((counter) => ({
				...counter,
				initial: 0,
			})),
			conditions: [
				...timeConditions.conditions,
				targetActive.condition,
			],
		},
		result: {
			...actor,
			uid: "result",
			counters: actor.counters?.map((counter) =>
				counter.uid !== "energy"
					? counter
					: {
							...counter,
							initial: 5,
							influences: [
								{
									uid: "cap",
									title: "Cap",
									conditionUid: "condition:daytime",
									modifier: {
										type: "counter-adjustment",
										bound: "max",
										adjust: -10,
									},
								},
							],
						},
			),
			conditions: [
				...timeConditions.conditions,
				empty.condition,
			],
		},
	});
	const target = config.items.target;
	const result = config.items.result;
	return GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			target: {
				...target,
				reactions: target.reactions?.map((reaction) => ({
					...reaction,
					lines: reaction.lines.map((reference) => ({
						...reference,
						line: {
							...reference.line,
							uid: "target:" + reference.line.uid,
						},
					})),
				})),
			},
			result: {
				...result,
				reactions: [
					...(result.reactions ?? []).map((reaction) => ({
						...reaction,
						lines: reaction.lines.map((reference) => ({
							...reference,
							line: {
								...reference.line,
								uid: "result:" + reference.line.uid,
							},
						})),
					})),
					{
						uid: "pending",
						title: "Pending",
						conditionUid: "condition:daytime",
						lines: [
							{
								line: {
									uid: "result:pending",
									title: "Pending",
									input: [
										{
											type: "counter",
											counterUid: "energy",
											target: {
												type: "self",
											},
											cost: 11,
										},
									],
								},
								weight: 1,
							},
						],
					},
				],
			},
		},
	});
};

export const createInvalidReactionCounterConfigFn = () => {
	const actor = createReactionConfigFn().items.source;
	return createReactionConfigFn({
		source: {
			reactions: [
				{
					uid: "watch",
					title: "Watch",
					conditionUid: "condition:daytime",
					lines: [
						{
							line: actor.reactions![0].lines[0].line,
							weight: 1,
						},
					],
				},
			],
			counters: actor.counters?.map((counter) =>
				counter.uid !== "energy"
					? counter
					: {
							...counter,
							influences: [
								{
									uid: "invalid",
									title: "Invalid",
									conditionUid: "condition:daytime",
									modifier: {
										type: "counter-adjustment",
										bound: "min",
										adjust: 20,
									},
								},
							],
						},
			),
		},
	});
};
