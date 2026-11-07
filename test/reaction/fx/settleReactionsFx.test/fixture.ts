import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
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

export const addCounterFn = (counterUid: string, delta = 1): OutcomeSchema.Type => ({
	type: "counter",
	counterUid,
	delta,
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
									},
								],
							},
						],
					},
				],
			},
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
				...outcomeTableFn([
					addCounterFn("hits"),
				]),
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
												target: {
													type: "position",
													spaceUid: "home",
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
													itemUid: "source",
												},
											],
										},
									],
								},
							],
						},
					},
				],
			},
		},
	});
};

export const createReactionBlockedConfigFn = () =>
	createReactionConfigFn({
		width: 3,
		height: 1,
		source: {
			reactions: [
				{
					uid: "watch",
					title: "Watch",
					conditionUid: "condition:daytime",
					...OutcomePlanSchema.parse({
						type: "roll-set",
						sets: [
							1,
							99,
						].map((delta) => ({
							type: "sequence",
							weight: 1,
							outcome: [
								addCounterFn("hits", delta),
								{
									type: "item",
									subject: "item",
									itemUid: "output",
									placement: "drop",
									quantity: {
										min: 2,
										max: 2,
									},
								},
							],
						})),
					}),
				},
			],
		},
	});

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
					...outcomeTableFn([
						addCounterFn("energy"),
					]),
				},
				{
					uid: "down",
					title: "Down",
					conditionUid: "high",
					...outcomeTableFn([
						{
							...addCounterFn("energy"),
							type: "counter",
							counterUid: "energy",
							delta: -1,
						},
					]),
				},
			],
		},
	});
};

export const createTickReactionConfigFn = () => {
	const actor = createReactionConfigFn().items.source;
	const active = conditionFn(counterRuleFn("energy", 1));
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
				...outcomeTableFn([
					addCounterFn("hits"),
					{
						type: "order",
						productionUid: "target-charge",
						target: {
							type: "query",
							itemUid: "target",
							distance: "any",
						},
					},
				]),
			})),
			production: {
				defaultLineUid: "charge",
				lines: [
					{
						uid: "charge",
						title: "Charge",
						input: [],
						outcome: outcomeTableFn([
							addCounterFn("energy"),
						]),
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		},
		target: {
			...actor,
			uid: "target",
			production: {
				lines: [
					{
						uid: "target-charge",
						title: "Charge target",
						input: [],
						runtimeMs: 0,
						ui: "default",
						outcome: outcomeTableFn([
							addCounterFn("energy"),
						]),
					},
				],
			},
			counters: actor.counters?.map((counter) => ({
				...counter,
				initial: 0,
			})),
			conditions: [
				...timeConditions.conditions,
				active.condition,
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
						},
			),
			conditions: [
				...timeConditions.conditions,
				empty.condition,
			],
		},
	});
	return config;
};
