import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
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

const guaranteedOutput = (itemId: string) => [
	{
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed" as const,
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
						...constantOutcomeConditions,
					},
				],
			},
		],
	},
];

export const multiSpaceTestConfig = GameConfigSchema.parse({
	materials: [
		"origin",
		"log",
		"blocker",
		"mergeSource",
		"mergeTarget",
		"payer",
		"workshop",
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
		origin: {
			...constantConditions,
			...baseItem({
				id: "origin",
			}),
			lines: [],
		},
		log: {
			...constantConditions,
			...baseItem({
				id: "log",
			}),
			lines: [],
		},
		blocker: {
			...constantConditions,
			...baseItem({
				id: "blocker",
			}),
			lines: [],
		},
		mergeSource: {
			...constantConditions,
			...baseItem({
				id: "mergeSource",
			}),
			merge: [
				{
					uid: "merge:d7d0caee3bc39f74b1222d8c",
					on: "dragged" as const,
					first: "dragged",
					target: {
						type: "item",
						itemUid: "mergeTarget",
					},
					dragged: [
						{
							lineUid: "merge-line:d7d0caee3bc39f74b1222d8c:dragged",
							weight: 1,
						},
					],
				},
			],
			lines: [
				...[],
				{
					uid: "merge-line:d7d0caee3bc39f74b1222d8c:dragged",
					title: "dragged Merge",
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
		mergeTarget: {
			...constantConditions,
			...baseItem({
				id: "mergeTarget",
			}),
			lines: [],
		},
		payer: {
			...constantConditions,
			...baseItem({
				id: "payer",
			}),
			lines: [],
		},
		workshop: {
			...constantConditions,
			...baseItem({
				id: "workshop",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:workshop:material",
					title: "Material",
					description: "Stores one log.",
					input: [
						{
							type: "materials",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: "log",
								},
							},
							quantity: {
								min: 1,
								max: 1,
							},
							mode: "consume",
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:workshop:material",
						lineUid: "line:workshop:material",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		worker: {
			...constantConditions,
			...baseItem({
				id: "worker",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:worker:run",
					title: "Run",
					description: "Produces one log.",
					input: [],
					outcome: guaranteedOutput("log"),
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:worker:run",
						lineUid: "line:worker:run",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		temporary: {
			...constantConditions,
			...baseItem({
				id: "temporary",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "expiry:temporary",
					title: "Expiry",
					description: "Expiry",
					input: [],
					outcome: guaranteedOutput("log").map((set) => ({
						...set,
						roll: set.roll.map((roll) => ({
							...roll,
							outcome: [
								{
									type: "remove",
									...constantOutcomeConditions,
								},
								...roll.outcome,
							],
						})),
					})),
				},
			],
			lifetime: {
				durationMs: 600,
				lines: [
					{
						lineUid: "expiry:temporary",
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
