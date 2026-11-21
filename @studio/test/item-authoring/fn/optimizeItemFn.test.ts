// long-file: 369 lines; two optimizeItemFn contracts on one Item fixture: certain-outcome simplification and retained availability; the bulk is literal outcome plans read side by side.
const U = {
	actor: 101,
	reward: 102,
	material: 501,
	apply: 601,
	mixed: 1001,
	alternatives: 1002,
	trueGroup: 1003,
	selfGroup: 1004,
	health: 701,
} as const;
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { optimizeItemFn } from "~studio/item-authoring/fn/optimizeItemFn";

const move = {
	type: "move",
} as const;
const drop = {
	type: "item",
	subject: "item",
	itemUid: U.reward,
	quantity: {
		min: 1,
		max: 3,
	},
	placement: "drop",
} as const;
const fixtureFn = (outcomes: readonly unknown[]) =>
	ItemSchema.parse({
		uid: U.actor,
		title: "Actor",
		ui: "detail",
		trigger: "open",
		artwork: {
			materialUid: U.material,
			scale: 1,
		},
		conditions: [],
		production: {
			lines: outcomes.map((outcome, index) => ({
				uid: 2001 + index,
				title: `Recipe ${index}`,
				input: [],
				runtimeMs: 0,
				outcome: OutcomePlanSchema.parse(outcome),
			})),
		},
	});

it("simplifies certain outcomes without changing identity, weighted alternatives or stochastic draws", () => {
	const item = fixtureFn([
		{
			type: "roll",

			roll: [
				{
					chance: 100,
					outcome: [
						{
							...move,
						},
					],
				},
				{
					chance: 100,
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
							chance: 100,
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
							chance: 50,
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
							chance: 1,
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
	item.interactions = [
		{
			uid: U.apply,
			on: "apply",
			selector: {
				type: "any",
			},
			dragged: InteractionBranchSchema.parse({
				type: "roll",
				roll: [
					{
						chance: 100,
						outcome: [
							drop,
							drop,
						],
					},
				],
			}),
		},
	];
	const baseline = structuredClone(item);
	const optimized = optimizeItemFn(item);
	expect(optimized.production?.lines.map(({ outcome }) => outcome)).toEqual([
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
							chance: 50,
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
					chance: 1,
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
					drop,
					drop,
				],
			},
		},
	]);
	expect(item).toEqual(baseline);
	expect(optimized.uid).toBe(item.uid);
	expect(optimized.production?.lines.map(({ uid }) => uid)).toEqual(
		item.production?.lines.map(({ uid }) => uid),
	);
	expect(optimizeItemFn(optimized)).toBe(optimized);
});

it("retains authored availability and dynamic preflight on certain outcomes", () => {
	const item = fixtureFn([
		{
			type: "roll",
			roll: [
				{
					chance: 100,
					outcome: [
						{
							...move,
							available: U.mixed,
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
					available: U.mixed,
					roll: [
						{
							chance: 100,
							outcome: [
								{
									...move,
									available: U.mixed,
								},
							],
						},
					],
				},
			],
		},
	]);
	item.conditions.push({
		uid: U.mixed,
		title: "Mixed",
		root: {
			type: "group",
			uid: U.alternatives,
			title: "",
			operator: "or",
			children: [
				{
					type: "group" as const,
					operator: "and" as const,
					uid: U.trueGroup,
					title: "True",
					not: true,
					children: [
						{
							type: "time",
							min: 0,
							max: 21_600_000,
							not: true,
							hint: "Wait until dawn",
						},
					],
				},
				{
					type: "group" as const,
					operator: "and" as const,
					uid: U.selfGroup,
					title: "Needs Self",
					not: false,
					children: [
						{
							type: "counter",
							counterUid: U.health,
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
	expect(optimized.conditions.find(({ uid }) => uid === U.mixed)?.root).toMatchObject({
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
	expect(optimized.production?.lines.map(({ outcome }) => outcome)).toEqual([
		{
			type: "sequence",
			outcome: [
				{
					...move,
					available: U.mixed,
				},
			],
		},
		{
			type: "roll-set",
			sets: [
				{
					type: "sequence",
					weight: 1,
					available: U.mixed,
					outcome: [
						{
							...move,
							available: U.mixed,
						},
					],
				},
			],
		},
	]);
	expect(optimizeItemFn(optimized)).toBe(optimized);
});
