import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const CraftTestUids = {
	ordered: 11,
	random: 12,
	toolCraft: 13,
	sink: 14,
	blocker: 15,
	bonus: 16,
	product: 17,
	randomA: 18,
	randomB: 19,
	result: 20,
	tool: 21,
	home: 31,
	atmosphere: 41,
	hero: 42,
	orderedLine: 101,
	randomLine: 102,
	toolLine: 103,
	sinkLine: 104,
	toolCondition: 201,
} as const;
const U = CraftTestUids;
const timeConditionsFn = (uid: number) =>
	timeConditions({
		daytime: 1000 + uid * 10,
		daytimeRuleSet: 1001 + uid * 10,
		nighttime: 1002 + uid * 10,
		nighttimeRuleSet: 1003 + uid * 10,
	});

type OutputInput = {
	readonly type: "roll-set";
	readonly sets: readonly (z.input<typeof OutcomeRollsSchema> & {
		readonly weight?: number;
	})[];
};

const fixedDrop = (itemUid: number, quantity = 1) => ({
	subject: "item" as const,
	type: "item" as const,
	itemUid,
	placement: "drop" as const,
	quantity: {
		max: quantity,
		min: quantity,
	},
});

const guaranteedOutput = (
	...itemUids: readonly [
		number,
		...number[],
	]
): OutputInput => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			roll: [
				{
					outcome: [
						fixedDrop(itemUids[0]),
						...itemUids.slice(1).map((itemUid) => fixedDrop(itemUid)),
					],
					chance: 1,
				},
			],
		},
	],
});

const randomOutput = (...itemUids: ReadonlyArray<number>): OutputInput => ({
	type: "roll-set",
	sets: itemUids.map((itemUid) => ({
		type: "roll",
		roll: [
			{
				outcome: [
					fixedDrop(itemUid, 2),
				],
				chance: 1 as const,
			},
		],
		weight: 1,
	})),
});

const craftItem = ({
	id,
	title,
	lineUid,
	inputItemUid,
	outcome,
}: {
	readonly id: number;
	readonly title: string;
	readonly lineUid: number;
	readonly inputItemUid?: number;
	readonly outcome?: OutputInput;
}) =>
	({
		...timeConditionsFn(id),
		artwork: {
			scale: 0.8,
			materialUid: id + 40,
		},
		description: title,
		ui: "production",
		trigger: "open",
		title,
		uid: id,
		conditions: [
			...timeConditionsFn(id).conditions,
			...(inputItemUid === undefined
				? []
				: [
						{
							uid: U.toolCondition,
							title: "Tool",
							root: {
								type: "range" as const,
								min: 1,
								query: {
									distance: "far" as const,
									selector: {
										type: "item" as const,
										itemUid: inputItemUid,
									},
								},
							},
						},
					]),
		],

		production: {
			lines: [
				{
					uid: lineUid,
					description: `line:${title}`,
					input: [],
					runWhile: inputItemUid === undefined ? undefined : U.toolCondition,
					outcome: OutcomePlanSchema.parse({
						type: "roll-set",
						sets: (
							outcome?.sets ?? [
								{
									type: "roll",
									roll: [],
								},
							]
						).map((set) => ({
							...set,
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "remove",
										},
									],
								},
								...set.roll,
							],
						})),
					}),
					title: `line:${title}`,
					runtimeMs: 200,
					ui: "default",
				},
			],
		},
	}) satisfies z.input<typeof ItemSchema>;

const simpleItem = (id: number, title: string) =>
	({
		...timeConditionsFn(id),
		artwork: {
			scale: 0.8,
			materialUid: id + 40,
		},
		description: title,
		ui: "detail",
		trigger: "open",
		title,
		uid: id,
	}) satisfies z.input<typeof ItemSchema>;

/** One canonical parse owns every compact authored fixture builder above. */
export const craftCompletionConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		{
			uid: U.ordered,
			title: "craft:ordered-outcome",
		},
		{
			uid: U.random,
			title: "craft:random",
		},
		{
			uid: U.toolCraft,
			title: "craft:tool",
		},
		{
			uid: U.sink,
			title: "craft:sink",
		},
		{
			uid: U.blocker,
			title: "item:blocker",
		},
		{
			uid: U.bonus,
			title: "item:bonus",
		},
		{
			uid: U.product,
			title: "item:product",
		},
		{
			uid: U.randomA,
			title: "item:random-a",
		},
		{
			uid: U.randomB,
			title: "item:random-b",
		},
		{
			uid: U.result,
			title: "item:result",
		},
		{
			uid: U.tool,
			title: "item:tool",
		},
	].map(({ uid, title }) => createTestMaterial(uid + 40, uid + 60, `artwork:${title}`)),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	items: {
		[U.ordered]: craftItem({
			id: U.ordered,
			title: "craft:ordered-outcome",
			lineUid: U.orderedLine,

			outcome: guaranteedOutput(U.bonus, U.result),
		}),
		[U.random]: craftItem({
			id: U.random,
			title: "craft:random",
			lineUid: U.randomLine,
			outcome: randomOutput(U.randomA, U.randomB),
		}),
		[U.toolCraft]: craftItem({
			id: U.toolCraft,
			title: "craft:tool",
			lineUid: U.toolLine,
			inputItemUid: U.tool,
			outcome: guaranteedOutput(U.product),
		}),
		[U.sink]: craftItem({
			id: U.sink,
			title: "craft:sink",
			lineUid: U.sinkLine,
		}),
		[U.blocker]: simpleItem(U.blocker, "item:blocker"),
		[U.bonus]: simpleItem(U.bonus, "item:bonus"),
		[U.product]: simpleItem(U.product, "item:product"),
		[U.randomA]: simpleItem(U.randomA, "item:random-a"),
		[U.randomB]: simpleItem(U.randomB, "item:random-b"),
		[U.result]: simpleItem(U.result, "item:result"),
		[U.tool]: simpleItem(U.tool, "item:tool"),
	},
	meta: {
		defaultSpaceSize: {
			height: 2,
			width: 3,
		},
		id: "game:craft-completion",
		title: "Craft completion",
	},
	resources: {
		hero: U.hero,
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	spaces: [
		{
			uid: U.home,
			title: "home",
			width: 3,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
} satisfies z.input<typeof GameConfigSchema>);
