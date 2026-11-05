import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const baseItem = ({ id }: { id: string }) => ({
	uid: id,

	title: id,
	description: id,
	ui: "production" as const,
	trigger: "open",
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const guaranteedOutput = ({ itemId }: { itemId: string }) => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			...constantOutcomeConditions,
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
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	],
});

const expiryLineFn = (uid: string, outcome: ReturnType<typeof guaranteedOutput>) => ({
	...constantLineConditions,
	uid,
	title: "Expiry",
	description: "Expiry",
	input: [],
	outcome,
});

export const createTemporaryLifetimeTestConfig = () =>
	GameConfigSchema.parse({
		materials: [
			"blocker",
			"result",
			"temporaryPlain",
			"temporaryOutput",
			"producer",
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
			id: "game:temporary-lifetime",
			title: "Temporary lifetime test",
			board: {
				width: 4,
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
			blocker: {
				...constantConditions,
				...baseItem({
					id: "blocker",
				}),
				lines: [],
			},
			result: {
				...constantConditions,
				...baseItem({
					id: "result",
				}),
				lines: [],
			},
			temporaryPlain: {
				...constantConditions,
				...baseItem({
					id: "temporaryPlain",
				}),
				lines: [],
				lifetime: {
					durationMs: 600,
					lines: [],
				},
			},
			temporaryOutput: {
				...constantConditions,
				...baseItem({
					id: "temporaryOutput",
				}),
				lines: [
					expiryLineFn(
						"expiry:temporaryOutput",
						guaranteedOutput({
							itemId: "result",
						}),
					),
				],
				lifetime: {
					durationMs: 600,
					lines: [
						{
							lineUid: "expiry:temporaryOutput",
							weight: 1,
						},
					],
				},
			},
			producer: {
				...constantConditions,
				...baseItem({
					id: "producer",
				}),
				lines: [
					{
						...constantLineConditions,
						uid: "line:producer:temporary",
						title: "Temporary",
						description: "Produces one temporary item.",
						input: [],
						outcome: guaranteedOutput({
							itemId: "temporaryPlain",
						}),
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:producer:temporary",
							lineUid: "line:producer:temporary",
							runtimeMs: 200,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
		spaces: [
			{
				uid: "home",
				title: "home",
				width: 4,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	});
