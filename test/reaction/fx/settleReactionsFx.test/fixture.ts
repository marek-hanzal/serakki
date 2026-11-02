import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

export const outcomeTableFn = (
	outcome: [
		OutcomeSchema.Type,
		...OutcomeSchema.Type[],
	],
): OutcomeTableSchema.Type => [
	{
		...constantOutcomeConditions,
		weight: 1,
		roll: [
			{
				type: "guaranteed",
				outcome,
			},
		],
	},
];

export const addCounterFn = (counterUid: string, amount = 1): OutcomeSchema.Type => ({
	type: "counter",
	target: {
		type: "self",
	},
	counterUid,
	operation: "add",
	amount,
	...constantOutcomeConditions,
});

export const conditionFn = (rule: RuleSchema.Type, uid = "sensor") => ({
	ruleSet: {
		uid,
		title: uid,
		rules: [
			rule,
		],
	},
	condition: {
		uid,
		title: uid,
		ruleSets: [
			{
				ruleSetUid: uid,
				not: false,
			},
		],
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
		lines: [
			{
				uid: "interaction-line:1910a1f251d920c999ff143a:dragged",
				title: "dragged Apply/Receive",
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
		board: {
			width,
			height,
		},
		rule: {
			uid: "interaction:1910a1f251d920c999ff143a",
			on: "apply" as const,
			first: "target",
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "interaction-line:1910a1f251d920c999ff143a:dragged",
					weight: 1,
				},
			],
		},
	});
	const sensor = conditionFn({
		type: "exists",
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
				name: "hits",
				title: "Hits",
				initial: 0,
				min: 0,
			},
			{
				uid: "energy",
				name: "energy",
				title: "Energy",
				initial: 10,
				min: 0,
				max: 10,
			},
			{
				uid: "gate",
				name: "gate",
				title: "Gate",
				initial: 1,
				min: 0,
				max: 1,
			},
		],
		ruleSets: [
			...constantConditions.ruleSets,
			sensor.ruleSet,
		],
		conditions: [
			...constantConditions.conditions,
			sensor.condition,
		],
		lines: [
			{
				uid: "react",
				title: "React",
				...constantLineConditions,
				input: [],
				outcome: outcomeTableFn([
					addCounterFn("hits"),
				]),
			},
		],
		reactions: [
			{
				uid: "watch",
				title: "Watch",
				conditionUid: "sensor",
				lines: [
					{
						lineUid: "react",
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
						conditionUid: "condition:always",
						lines: [
							{
								lineUid: "react",
								weight: 1,
							},
						],
					},
				],
				lines: [
					{
						uid: "react",
						title: "Reshape",
						...constantLineConditions,
						input: [],
						outcome: [
							{
								...constantOutcomeConditions,
								weight: 1,
								roll: [
									{
										type: "chance",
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
												...constantOutcomeConditions,
											},
										],
									},
								],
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
						first: "dragged",
						selector: {
							type: "item",
							itemUid: "source",
						},
						dragged: [
							{
								lineUid: "interaction-line:afeaeaa6d49eb1e34a40c33f:dragged",
								weight: 1,
							},
						],
						receiver: [
							{
								lineUid: "interaction-line:afeaeaa6d49eb1e34a40c33f:target",
								weight: 1,
							},
						],
					},
				],
				lines: [
					{
						uid: "interaction-line:afeaeaa6d49eb1e34a40c33f:target",
						title: "target Apply/Receive",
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
												type: "replace",
												itemUid: "source",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
					{
						uid: "interaction-line:afeaeaa6d49eb1e34a40c33f:dragged",
						title: "dragged Apply/Receive",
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
												type: "remove",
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
			},
		},
	});
};

export const createReactionInputsConfigFn = () => {
	const sensor = conditionFn(counterRuleFn("gate", 1));
	const config = createReactionConfigFn({
		source: {
			ruleSets: [
				...constantConditions.ruleSets,
				sensor.ruleSet,
			],
			conditions: [
				...constantConditions.conditions,
				sensor.condition,
			],
			lines: [
				{
					uid: "react",
					title: "React",
					...constantLineConditions,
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
							quantity: {
								min: 1,
								max: 2,
							},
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
							quantity: {
								min: 1,
								max: 1,
							},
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
				lines: [
					...owner.lines,
					{
						uid: "unaffordable",
						title: "Unaffordable alternative",
						...constantLineConditions,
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
				],
				reactions: [
					{
						uid: "watch",
						title: "Watch",
						conditionUid: "sensor",
						lines: [
							{
								lineUid: "react",
								weight: 1,
							},
							{
								lineUid: "unaffordable",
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
					conditionUid: "condition:always",
					lines: [
						{
							lineUid: "react",
							weight: 1,
						},
					],
				},
			],
			lines: [
				{
					uid: "react",
					title: "React",
					...constantLineConditions,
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
							quantity: {
								min: 1,
								max: 1,
							},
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
							...constantOutcomeConditions,
						},
					]),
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
				lines: [
					...owner.lines,
					{
						uid: "safe",
						title: "Safe alternative",
						...constantLineConditions,
						input: [],
					},
				],
				reactions: [
					{
						uid: "watch",
						title: "Watch",
						conditionUid: "condition:always",
						lines: [
							{
								lineUid: "react",
								weight: 999,
							},
							{
								lineUid: "safe",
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
					name: "energy",
					title: "Energy",
					initial: 0,
					min: 0,
					max: 1,
				},
			],
			ruleSets: [
				...constantConditions.ruleSets,
				low.ruleSet,
				high.ruleSet,
			],
			conditions: [
				...constantConditions.conditions,
				low.condition,
				high.condition,
			],
			lines: [
				{
					uid: "up",
					title: "Up",
					...constantLineConditions,
					input: [],
					outcome: outcomeTableFn([
						addCounterFn("energy"),
					]),
				},
				{
					uid: "down",
					title: "Down",
					...constantLineConditions,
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
							...constantOutcomeConditions,
						},
					]),
				},
			],
			reactions: [
				{
					uid: "up",
					title: "Up",
					conditionUid: "low",
					lines: [
						{
							lineUid: "up",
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
							lineUid: "down",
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
			ruleSets: [
				...constantConditions.ruleSets,
				active.ruleSet,
			],
			conditions: [
				...constantConditions.conditions,
				active.condition,
			],
			lines: [
				{
					uid: "charge",
					title: "Charge",
					...constantLineConditions,
					input: [],
					outcome: outcomeTableFn([
						addCounterFn("energy"),
					]),
				},
				{
					uid: "react",
					title: "React",
					...constantLineConditions,
					input: [],
					outcome: outcomeTableFn([
						addCounterFn("hits"),
						{
							type: "counter",
							counterUid: "energy",
							amount: 1,
							operation: "add",
							...constantOutcomeConditions,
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
		target: {
			...actor,
			uid: "target",
			counters: actor.counters?.map((counter) => ({
				...counter,
				initial: 0,
			})),
			ruleSets: [
				...constantConditions.ruleSets,
				targetActive.ruleSet,
			],
			conditions: [
				...constantConditions.conditions,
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
								"cap",
							],
						},
			),
			ruleSets: [
				...constantConditions.ruleSets,
				empty.ruleSet,
			],
			conditions: [
				...constantConditions.conditions,
				empty.condition,
			],
			influences: [
				{
					uid: "cap",
					title: "Cap",
					conditionUid: "condition:always",
					modifier: {
						type: "counter-adjustment",
						bound: "max",
						adjust: -10,
					},
				},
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
				lines: target.lines.map((line) => ({
					...line,
					uid: "target:" + line.uid,
				})),
				reactions: target.reactions?.map((reaction) => ({
					...reaction,
					lines: reaction.lines.map((reference) => ({
						...reference,
						lineUid: "target:" + reference.lineUid,
					})),
				})),
			},
			result: {
				...result,
				lines: [
					...result.lines.map((line) => ({
						...line,
						uid: "result:" + line.uid,
					})),
					{
						uid: "result:pending",
						title: "Pending",
						...constantLineConditions,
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
				],
				reactions: [
					...(result.reactions ?? []).map((reaction) => ({
						...reaction,
						lines: reaction.lines.map((reference) => ({
							...reference,
							lineUid: "result:" + reference.lineUid,
						})),
					})),
					{
						uid: "pending",
						title: "Pending",
						conditionUid: "condition:always",
						lines: [
							{
								lineUid: "result:pending",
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
					conditionUid: "condition:always",
					lines: [
						{
							lineUid: "react",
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
								"invalid",
							],
						},
			),
			influences: [
				{
					uid: "invalid",
					title: "Invalid",
					conditionUid: "condition:always",
					modifier: {
						type: "counter-adjustment",
						bound: "min",
						adjust: 20,
					},
				},
			],
		},
	});
};
