import { match } from "ts-pattern";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

type OutputInput = z.input<typeof OutcomeTableSchema>;

const fixedDrop = (itemUid: string, quantity = 1) => ({
	subject: "item" as const,
	type: "item" as const,
	itemUid,
	placement: "drop" as const,
	quantity: {
		max: quantity,
		min: quantity,
	},
	...constantOutcomeConditions,
});

const guaranteedOutput = (...itemUids: ReadonlyArray<string>): OutputInput =>
	OutcomeTableSchema.parse({
		type: "roll-set",
		sets: [
			{
				...constantOutcomeConditions,
				roll: [
					{
						outcome: itemUids.map((itemUid) => fixedDrop(itemUid)),
						chance: 1,
					},
				],
			},
		],
	});

const randomOutput = (...itemUids: ReadonlyArray<string>): OutputInput =>
	OutcomeTableSchema.parse({
		type: "roll-set",
		sets: itemUids.map((itemUid) => ({
			...constantOutcomeConditions,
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
		...constantConditions,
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
		lines: [
			{
				...constantLineConditions,
				description: `line:${id}`,
				uid: `line:${id}`,
				input:
					inputItemUid === undefined
						? []
						: [
								{
									mode: "reserve",
									quantity: 1,
									query: {
										distance: "far" as const,
										selector: {
											itemUid: inputItemUid,
											type: "item",
										},
									},
									type: "materials",
								},
							],
				outcome: OutcomeTableSchema.parse({
					type: "roll-set",
					sets: match(outcome)
						.with(
							{
								type: "roll-set",
							},
							({ sets }) => sets,
						)
						.with(
							{
								type: "roll",
							},
							(root) => [
								root,
							],
						)
						.with(undefined, () => [
							{
								...constantOutcomeConditions,
								roll: [],
							},
						])
						.exhaustive()
						.map((set) => ({
							...set,
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "remove",
											...constantOutcomeConditions,
										},
									],
								},
								...set.roll,
							],
						})),
				}),
				title: `line:${id}`,
			},
		],
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: `line:${id}`,
					lineUid: `line:${id}`,
					runtimeMs: 200,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		},
	}) satisfies z.input<typeof ItemSchema>;

const simpleItem = (id: string) =>
	({
		...constantConditions,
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
		lines: [],
	}) satisfies z.input<typeof ItemSchema>;

/** One canonical parse owns every compact authored fixture builder above. */
export const craftCompletionConfig = GameConfigSchema.parse({
	materials: [
		"craft:ordered-outcome",
		"craft:random",
		"craft:reserve",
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
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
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
		"craft:reserve": craftItem({
			id: "craft:reserve",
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
		board: {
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
