import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { optimizeItemFn } from "~/item-authoring/fn/optimizeItemFn";

const move = {
	type: "move",
} as const;
const drop = {
	type: "item",
	subject: "item",
	itemUid: "reward",
	quantity: {
		min: 1,
		max: 3,
	},
	placement: "drop",
} as const;
const fixtureFn = (outcomes: readonly unknown[]) =>
	ItemSchema.parse({
		uid: "actor",
		title: "Actor",
		ui: "detail",
		trigger: "open",
		progress: "default",
		artwork: {
			materialUid: "material",
			scale: 1,
		},
		conditions: [],
		reactions: [
			{
				uid: "reaction",
				title: "Reaction",
				conditionUid: "condition:daytime",
				lines: outcomes.map((outcome, index) => ({
					weight: 1,
					uid: `line:${index}`,
					title: `Line ${index}`,
					input: [],
					outcome,
				})),
			},
		],
	});

it.each([
	"interval",
	"lifetime",
	"reaction",
] as const)(
	"collapses a deterministic %s while retaining meaningful Line selection and metadata",
	(kind) => {
		const item = fixtureFn([
			undefined,
		]);
		const line = {
			uid: "expiry",
			title: "Expiry",
			input: [],
			weight: 7,
			outcome: {
				type: "roll",
				roll: [
					{
						chance: 1,
						outcome: [
							move,
							{
								...drop,
								available: "night",
							},
						],
					},
				],
			},
		} as const;
		const identity = {
			reaction: {
				uid: "reaction",
				title: "Reaction",
				conditionUid: "condition:daytime",
			},
			interval: {
				intervalMs: 600,
			},
			lifetime: {
				durationMs: 600,
			},
		}[kind];
		const withLinesFn = (lines: readonly unknown[]) =>
			ItemSchema.parse({
				...item,
				...(kind === "reaction"
					? {
							reactions: [
								{
									...identity,
									lines,
								},
							],
						}
					: {
							[kind]: {
								...identity,
								lines,
							},
						}),
			});
		const actionFn = (item: ItemSchema.Type) =>
			kind === "reaction" ? item.reactions?.[0] : item[kind];
		const weighted = withLinesFn([
			line,
		]);
		const optimized = optimizeItemFn(weighted);
		const sequence = {
			type: "sequence",
			...identity,
			outcome: [
				move,
				{
					...drop,
					available: "night",
				},
			],
		};
		expect(actionFn(optimized)).toEqual(sequence);
		expect(optimizeItemFn(optimized)).toBe(optimized);
		const gated = withLinesFn([
			{
				...line,
				available: "ready",
			},
		]);
		const optimizedGate = optimizeItemFn(gated);
		if (kind === "interval")
			expect(actionFn(optimizedGate)).toEqual({
				...sequence,
				available: "ready",
			});
		else expect(actionFn(optimizedGate)).toHaveProperty("lines");
		expect(optimizeItemFn(optimizedGate)).toBe(optimizedGate);
		const roll = {
			type: "roll",
			roll: [
				{
					chance: 0.5,
					outcome: [
						drop,
					],
				},
			],
		};
		const rolled = withLinesFn([
			{
				...line,
				outcome: roll,
			},
		]);
		const optimizedRoll = actionFn(optimizeItemFn(rolled));
		if (kind === "interval")
			expect(optimizedRoll).toEqual({
				...identity,
				...roll,
			});
		else expect(optimizedRoll).toHaveProperty("lines");
		expect(
			actionFn(
				optimizeItemFn(
					weighted,
					new Set([
						"expiry",
					]),
				),
			),
		).toHaveProperty("lines");
		for (const lines of [
			[
				{
					...line,
					description: "Preserve this recipe note.",
				},
			],
			[
				{
					...line,
					input: [
						{
							type: "counter",
							target: {
								type: "self",
							},
							counterUid: "fuel",
							cost: 1,
						},
					],
				},
			],
			[
				{
					...line,
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "lock",
							},
						],
					},
				},
			],
			[
				line,
				{
					...line,
					uid: "alternative",
				},
			],
		]) {
			expect(actionFn(optimizeItemFn(withLinesFn(lines)))).toHaveProperty("lines");
		}
	},
);

it("simplifies certain outcomes without changing identity, weighted alternatives or stochastic draws", () => {
	const item = fixtureFn([
		{
			type: "roll",

			roll: [
				{
					chance: 1,
					outcome: [
						{
							...move,
						},
					],
				},
				{
					chance: 1,
					outcome: [
						{
							...drop,
						},
					],
				},
			],
		},
		{
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 3,

					roll: [
						{
							chance: 1,
							outcome: [
								{
									...move,
								},
								{
									...drop,
								},
							],
						},
					],
				},
				{
					type: "roll",
					weight: 7,

					roll: [
						{
							chance: 0,
							outcome: [
								{
									...drop,
								},
							],
						},
						{
							chance: 0.5,
							outcome: [
								{
									...move,
								},
							],
						},
					],
				},
			],
		},
		{
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 17,

					roll: [
						{
							chance: 0.5,
							outcome: [
								{
									...drop,
								},
							],
						},
					],
				},
			],
		},
	]);
	const weighted = item.reactions?.[0];
	if (weighted === undefined || weighted.type === "sequence")
		throw new Error("Expected a weighted Reaction");
	item.interactions = [
		{
			uid: "apply",
			on: "apply",
			selector: {
				type: "any",
			},
			dragged: [
				{
					...weighted.lines[0],
					uid: "embedded",
					weight: 2,
				},
			],
			receiver: [
				{
					...weighted.lines[0],
					uid: "locked",
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "lock",
							},
						],
					},
				},
			],
		},
	];
	const baseline = structuredClone(item);
	const optimized = optimizeItemFn(item);
	const action = optimized.reactions?.[0];
	if (action === undefined || action.type === "sequence")
		throw new Error("Expected a weighted Reaction");
	expect(action.lines.map(({ outcome }) => outcome)).toEqual([
		{
			type: "sequence",
			outcome: [
				move,
				drop,
			],
		},
		{
			type: "roll-set",
			sets: [
				{
					type: "sequence",
					weight: 3,

					outcome: [
						move,
						drop,
					],
				},
				{
					type: "roll",
					weight: 7,

					roll: [
						{
							chance: 0,
							outcome: [
								drop,
							],
						},
						{
							chance: 0.5,
							outcome: [
								move,
							],
						},
					],
				},
			],
		},
		{
			type: "roll",

			roll: [
				{
					chance: 0.5,
					outcome: [
						drop,
					],
				},
			],
		},
	]);
	expect(optimized.interactions).toEqual([
		{
			...item.interactions[0],
			dragged: {
				type: "sequence",
				outcome: [
					move,
					drop,
				],
			},
		},
	]);
	expect(item).toEqual(baseline);
	expect(optimized.uid).toBe(item.uid);
	expect(action.lines.map(({ uid }) => uid)).toEqual(weighted.lines.map(({ uid }) => uid));
	expect(optimized.artwork).toBe(item.artwork);
	expect(optimized.conditions).toBe(item.conditions);
	expect(optimizeItemFn(optimized)).toBe(optimized);
});

it("retains authored availability and dynamic preflight on certain outcomes", () => {
	const item = fixtureFn([
		{
			type: "roll",
			roll: [
				{
					chance: 1,
					outcome: [
						{
							...move,
							available: "mixed",
						},
					],
				},
			],
		},
		{
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					available: "mixed",
					roll: [
						{
							chance: 1,
							outcome: [
								{
									...move,
									available: "mixed",
								},
							],
						},
					],
				},
			],
		},
	]);
	item.conditions.push({
		uid: "mixed",
		title: "Mixed",
		root: {
			type: "group",
			uid: "mixed" + ":alternatives",
			title: "",
			operator: "or",
			children: [
				{
					type: "group" as const,
					operator: "and" as const,
					uid: "true",
					title: "True",
					not: true,
					children: [
						{
							type: "time",
							min: 0,
							max: 360,
							not: true,
							hint: "Wait until dawn",
						},
					],
				},
				{
					type: "group" as const,
					operator: "and" as const,
					uid: "self",
					title: "Needs Self",
					not: false,
					children: [
						{
							type: "counter",
							counterUid: "health",
							minInclusive: true,
							maxInclusive: true,
							min: 1,
							not: false,
						},
					],
				},
			],
		},
	});
	const optimized = optimizeItemFn(item);
	expect(optimized.conditions.find(({ uid }) => uid === "mixed")?.root).toMatchObject({
		type: "group",
		operator: "or",
		children: [
			{
				type: "time",
				not: false,
				hint: "Wait until dawn",
			},
			{
				type: "counter",
				not: false,
			},
		],
	});
	const action = optimized.reactions?.[0];
	if (action === undefined || action.type === "sequence")
		throw new Error("Expected a weighted Reaction");
	expect(action.lines.map((line) => line.outcome)).toEqual([
		{
			type: "sequence",
			outcome: [
				{
					...move,
					available: "mixed",
				},
			],
		},
		{
			type: "roll-set",
			sets: [
				{
					type: "sequence",
					weight: 1,
					available: "mixed",
					outcome: [
						{
							...move,
							available: "mixed",
						},
					],
				},
			],
		},
	]);
	expect(optimizeItemFn(optimized)).toBe(optimized);
});
