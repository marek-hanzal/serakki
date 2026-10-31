import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const baseItem = ({ id }: { id: string }) => ({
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
	...constantConditions,
	materials: [
		"origin",
		"log",
		"blocker",
		"mergeSource",
		"mergeTarget",
		"payer",
		"workshop",
		"unitsProducer",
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
			...baseItem({
				id: "origin",
			}),
			lines: [],
		},
		log: {
			...baseItem({
				id: "log",
			}),
			lines: [],
		},
		blocker: {
			...baseItem({
				id: "blocker",
			}),
			lines: [],
		},
		mergeSource: {
			...baseItem({
				id: "mergeSource",
			}),
			merge: [
				{
					target: {
						type: "item",
						itemUid: "mergeTarget",
					},
					action: "consume",
					effect: "keep",
				},
			],
			lines: [],
		},
		mergeTarget: {
			...baseItem({
				id: "mergeTarget",
			}),
			lines: [],
		},
		payer: {
			...baseItem({
				id: "payer",
			}),
			lines: [],
			units: {
				amount: 1,
				lines: [],
			},
		},
		workshop: {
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
		unitsProducer: {
			...baseItem({
				id: "unitsProducer",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:units:run",
					title: "Units",
					description: "Uses one nearby payer unit.",
					input: [
						{
							type: "units",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: "payer",
								},
							},
							units: {
								from: "target",
								cost: 1,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:units:run",
						lineUid: "line:units:run",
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
