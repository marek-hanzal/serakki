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
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "origin",
			}),
		},
		log: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "log",
			}),
		},
		blocker: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "blocker",
			}),
		},
		mergeSource: {
			maxQueueSize: 1,
			lines: [],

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
		},
		mergeTarget: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "mergeTarget",
			}),
		},
		payer: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "payer",
			}),

			units: {
				amount: 1,
			},
		},
		workshop: {
			...baseItem({
				id: "workshop",
			}),

			maxQueueSize: 1,
			lines: [
				{
					...constantLineConditions,
					uid: "line:workshop:material",
					title: "Material",
					description: "Stores one log.",
					runtimeMs: 200,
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
		},
		unitsProducer: {
			...baseItem({
				id: "unitsProducer",
			}),

			maxQueueSize: 1,
			lines: [
				{
					...constantLineConditions,
					uid: "line:units:run",
					title: "Units",
					description: "Uses one nearby payer unit.",
					runtimeMs: 200,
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
		},
		worker: {
			...baseItem({
				id: "worker",
			}),

			maxQueueSize: 1,
			lines: [
				{
					...constantLineConditions,
					uid: "line:worker:run",
					title: "Run",
					description: "Produces one log.",
					runtimeMs: 200,
					input: [],
					outcome: guaranteedOutput("log"),
				},
			],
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
					trigger: "item-termination",
					terminationCause: "expired" as const,
					runtimeMs: 0,
					input: [],
					outcome: guaranteedOutput("log"),
				},
			],
			maxQueueSize: 1,
			lifetime: {
				durationMs: 600,
				enable: true,
				rules: [],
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
