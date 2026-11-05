import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const baseItem = ({ id }: { id: string }) => ({
	ui: "simple-production",
	trigger: "open",
	uid: id,
	progress: "default",

	title: id,
	description: id,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const guaranteedOutput = (itemId: string) => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			roll: [
				{
					chance: 1 as const,
					outcome: [
						{
							subject: "item" as const,
							type: "item" as const,
							itemUid: itemId,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop" as const,
						},
					],
				},
			],
		},
	],
});

export const multiSpaceTestConfig = GameConfigSchema.parse({
	materials: [
		"log",
		"blocker",
		"interactionSource",
		"interactionTarget",
		"worker",
		"temporary",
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
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:multi-space",
		title: "Multi-space test",
		board: {
			width: 3,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		log: {
			...timeConditions,
			...baseItem({
				id: "log",
			}),
			lines: [],
		},
		blocker: {
			...timeConditions,
			...baseItem({
				id: "blocker",
			}),
			lines: [],
		},
		interactionSource: {
			...timeConditions,
			...baseItem({
				id: "interactionSource",
			}),
			interactions: [
				{
					uid: "interaction:d7d0caee3bc39f74b1222d8c",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "interactionTarget",
					},
					dragged: [
						{
							line: {
								uid: "interaction-line:d7d0caee3bc39f74b1222d8c:dragged",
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
				},
			],
			lines: [
				...[],
			],
		},
		interactionTarget: {
			...timeConditions,
			...baseItem({
				id: "interactionTarget",
			}),
			lines: [],
		},
		worker: {
			...timeConditions,
			...baseItem({
				id: "worker",
			}),
			lines: [],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:worker:run",
						line: {
							uid: "line:worker:run",
							title: "Run",
							description: "Produces one log.",
							input: [],
							outcome: guaranteedOutput("log"),
						},
						runtimeMs: 200,
						default: false,
						ui: "default",
					},
				],
			},
		},
		temporary: {
			...timeConditions,
			...baseItem({
				id: "temporary",
			}),
			lines: [],
			lifetime: {
				durationMs: 600,
				lines: [
					{
						line: {
							uid: "expiry:temporary",
							title: "Expiry",
							description: "Expiry",
							input: [],
							outcome: {
								type: "roll-set",
								sets: guaranteedOutput("log").sets.map((set) => ({
									...set,
									roll: set.roll.map((roll) => ({
										...roll,
										outcome: [
											{
												type: "remove",
											},
											...roll.outcome,
										],
									})),
								})),
							},
						},
						weight: 1,
					},
				],
			},
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-2",
			title: "room-2",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-3",
			title: "room-3",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

export const boardLocation = (space: string, x: number) => ({
	scope: "board" as const,
	space,
	position: {
		x,
		y: 0,
	},
});
