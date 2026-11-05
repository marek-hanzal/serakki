import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const move = {
	type: "move",
	...constantOutcomeConditions,
} satisfies OutcomeSchema.Type;
export const output = {
	subject: "item" as const,
	type: "item",
	itemUid: "output",
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
	...constantOutcomeConditions,
} satisfies OutcomeSchema.Type;
const base = createInteractionTestConfig({
	lines: [
		{
			uid: "interaction-line:51abcb9704d700cd711e5d49:target",
			title: "target Apply/Receive",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								chance: 1,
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
		},
		{
			uid: "interaction-line:51abcb9704d700cd711e5d49:dragged",
			title: "dragged Apply/Receive",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: OutcomeTableSchema.parse({
				type: "roll-set",
				sets: readOutcomeSetsFn(
					tableFn([
						{
							type: "space-reset",
							spaceUid: "cleared",
							targetSpaceUid: "cleared",
							...constantOutcomeConditions,
						},
						output,
					]),
				).map((set) => ({
					type: "roll",
					weight: 1,
					...constantOutcomeConditions,
					roll: [
						...readOutcomeRollsFn(set),
						{
							chance: 1,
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
				})),
			}),
		},
	],
	board: {
		width: 2,
		height: 1,
	},
	rule: {
		uid: "interaction:51abcb9704d700cd711e5d49",
		on: "receive" as const,
		selector: {
			type: "item",
			itemUid: "source",
		},
		dragged: [
			{
				lineUid: "interaction-line:51abcb9704d700cd711e5d49:dragged",
				weight: 1,
			},
		],
		receiver: [
			{
				lineUid: "interaction-line:51abcb9704d700cd711e5d49:target",
				weight: 1,
			},
		],
	},
});
base.items.target.interactions = base.items.source.interactions;
base.items.target.lines = base.items.source.lines;
delete base.items.source.interactions;
base.items.source.lines = [];
export const config = GameConfigSchema.parse({
	...base,
	start: {
		time: 720,
		currentSpaceUid: "cleared",
		initialSpaceUids: [
			"cleared",
		],
	},
	spaces: [
		...base.spaces.filter(
			(space) =>
				![
					"room",
					"cleared",
				].includes(space.uid),
		),
		{
			atmosphereUid: "atmosphere:default",
			uid: "room",
			title: "Room",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: "target",
					x: 0,
					y: 0,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			uid: "cleared",
			title: "Cleared",
			width: 2,
			height: 1,
			board: [],
		},
	],
	items: {
		...base.items,
		source: {
			...constantConditions,
			...base.items.source,
			lines: [
				...base.items.source.lines,
				LineSchema.parse({
					...constantLineConditions,
					uid: "walk",
					title: "Walk",
					input: [],
					outcome: tableFn([
						move,
						move,
					]),
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "walk",
						lineUid: "walk",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		blocker: {
			...constantConditions,
			...base.items.blocker,
			interactions: [
				{
					uid: "interaction:4b0b133ecb3f7dc473546282",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:4b0b133ecb3f7dc473546282:dragged",
							weight: 1,
						},
					],
				},
			],
			lines: [
				{
					uid: "interaction-line:4b0b133ecb3f7dc473546282:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "item",
												subject: "self",
												placement: "drop",
												destination: {
													...{
														type: "inventory",
														spaceUid: "room",
													},
													owner: "interaction-target",
												},
												enable: "condition:always",
												disable: "condition:never",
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
export const setupFx = Effect.gen(function* () {
	for (const [id, itemUid, x] of [
		[
			"moving",
			"source",
			0,
		],
		[
			"portal",
			"blocker",
			1,
		],
	] as const)
		yield* spawnItemFx({
			id,
			itemUid,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "cleared",
				}),
				position: {
					x,
					y: 0,
				},
			},
		});
});
