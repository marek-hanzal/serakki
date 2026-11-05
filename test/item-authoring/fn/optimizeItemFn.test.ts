import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { optimizeItemFn } from "~/item-authoring/fn/optimizeItemFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";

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
		...constantConditions,
		lines: outcomes.map((outcome, index) => ({
			uid: `line:${index}`,
			title: `Line ${index}`,
			...constantLineConditions,
			input: [],
			outcome,
		})),
	});

it("simplifies certain outcomes without changing identity, weighted alternatives or stochastic draws", () => {
	const item = fixtureFn([
		{
			type: "roll",
			...constantOutcomeConditions,
			roll: [
				{
					chance: 1,
					outcome: [
						{
							...move,
							...constantOutcomeConditions,
						},
					],
				},
				{
					chance: 1,
					outcome: [
						{
							...drop,
							...constantOutcomeConditions,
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
					...constantOutcomeConditions,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									...move,
									...constantOutcomeConditions,
								},
								{
									...drop,
									...constantOutcomeConditions,
								},
							],
						},
					],
				},
				{
					type: "roll",
					weight: 7,
					...constantOutcomeConditions,
					roll: [
						{
							chance: 0,
							outcome: [
								{
									...drop,
									...constantOutcomeConditions,
								},
							],
						},
						{
							chance: 0.5,
							outcome: [
								{
									...move,
									...constantOutcomeConditions,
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
					...constantOutcomeConditions,
					roll: [
						{
							chance: 0.5,
							outcome: [
								{
									...drop,
									...constantOutcomeConditions,
								},
							],
						},
					],
				},
			],
		},
	]);
	const baseline = structuredClone(item);
	const optimized = optimizeItemFn(item);
	expect(optimized.lines.map(({ outcome }) => outcome)).toEqual([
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
					...constantOutcomeConditions,
					outcome: [
						move,
						drop,
					],
				},
				{
					type: "roll",
					weight: 7,
					...constantOutcomeConditions,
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
			...constantOutcomeConditions,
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
	expect(item).toEqual(baseline);
	expect(optimized.uid).toBe(item.uid);
	expect(optimized.lines.map(({ uid }) => uid)).toEqual(item.lines.map(({ uid }) => uid));
	expect(optimized.artwork).toBe(item.artwork);
	expect(optimized.conditions).toBe(item.conditions);
	expect(optimizeItemFn(optimized)).toBe(optimized);
});

it("retains gates requiring dynamic preflight even when another alternative guarantees their boolean result", () => {
	const item = fixtureFn([
		{
			type: "roll",
			enable: "mixed",
			disable: constantOutcomeConditions.disable,
			roll: [
				{
					chance: 1,
					outcome: [
						{
							...move,
							enable: "mixed",
							disable: constantOutcomeConditions.disable,
						},
					],
				},
			],
		},
		{
			type: "roll-set",
			sets: [
				{
					type: "sequence",
					weight: 1,
					enable: "mixed",
					disable: constantOutcomeConditions.disable,
					outcome: [
						{
							...move,
							enable: "mixed",
							disable: constantOutcomeConditions.disable,
						},
					],
				},
			],
		},
	]);
	item.conditions.push({
		uid: "mixed",
		title: "Mixed",
		ruleSets: [
			{
				uid: "true",
				title: "True",
				not: false,
				rules: [
					{
						type: "constant",
						value: true,
						not: false,
					},
				],
			},
			{
				uid: "self",
				title: "Needs Self",
				not: false,
				rules: [
					{
						type: "counter",
						target: {
							type: "self",
						},
						counterUid: "health",
						minInclusive: true,
						maxInclusive: true,
						min: 1,
						not: false,
					},
				],
			},
		],
	});
	expect(optimizeItemFn(item)).toBe(item);
});
