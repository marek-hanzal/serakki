import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

type OutputInput = {
	readonly type: "roll-set";
	readonly sets: readonly (z.input<OutcomeRollsSchema> & {
		readonly weight?: number;
	})[];
};

const fixedDrop = (itemUid: string, quantity = 1) => ({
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
		string,
		...string[],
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

const randomOutput = (...itemUids: ReadonlyArray<string>): OutputInput => ({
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
	inputItemUid,
	outcome,
}: {
	readonly id: string;
	readonly inputItemUid?: string;
	readonly outcome?: OutputInput;
}) =>
	({
		...timeConditions,
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
		description: id,
		ui: "production",
		trigger: "open",
		progress: "default",
		title: id,
		uid: id,
		conditions: [
			...timeConditions.conditions,
			...(inputItemUid === undefined
				? []
				: [
						{
							uid: "tool",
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
			maxQueueSize: 1,
			lines: [
				{
					uid: `line:${id}`,
					description: `line:${id}`,
					input: [],
					available: inputItemUid === undefined ? undefined : "tool",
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
					title: `line:${id}`,
					runtimeMs: {
						base: 200,
					},
					ui: "default",
				},
			],
		},
	}) satisfies z.input<typeof ItemSchema>;

const simpleItem = (id: string) =>
	({
		...timeConditions,
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
		description: id,
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		title: id,
		uid: id,
	}) satisfies z.input<typeof ItemSchema>;

/** One canonical parse owns every compact authored fixture builder above. */
export const craftCompletionConfig = GameConfigSchema.parse({
	materials: [
		"craft:ordered-outcome",
		"craft:random",
		"craft:tool",
		"craft:sink",
		"item:blocker",
		"item:bonus",
		"item:product",
		"item:random-a",
		"item:random-b",
		"item:result",
		"item:tool",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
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
	items: {
		"craft:ordered-outcome": craftItem({
			id: "craft:ordered-outcome",

			outcome: guaranteedOutput("item:bonus", "item:result"),
		}),
		"craft:random": craftItem({
			id: "craft:random",
			outcome: randomOutput("item:random-a", "item:random-b"),
		}),
		"craft:tool": craftItem({
			id: "craft:tool",
			inputItemUid: "item:tool",
			outcome: guaranteedOutput("item:product"),
		}),
		"craft:sink": craftItem({
			id: "craft:sink",
		}),
		"item:blocker": simpleItem("item:blocker"),
		"item:bonus": simpleItem("item:bonus"),
		"item:product": simpleItem("item:product"),
		"item:random-a": simpleItem("item:random-a"),
		"item:random-b": simpleItem("item:random-b"),
		"item:result": simpleItem("item:result"),
		"item:tool": simpleItem("item:tool"),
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
		hero: "hero",
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 3,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
} satisfies z.input<typeof GameConfigSchema>);
