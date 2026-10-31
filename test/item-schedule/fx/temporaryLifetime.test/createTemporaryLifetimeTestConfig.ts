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
	ui: "default" as const,
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const guaranteedOutput = ({ itemId }: { itemId: string }) => [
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

const expiryLineFn = (uid: string, outcome: ReturnType<typeof guaranteedOutput>) => ({
	...constantLineConditions,
	uid,
	title: "Expiry",
	description: "Expiry",
	trigger: "item-termination",
	terminationCause: "expired" as const,
	runtimeMs: 0,
	input: [],
	outcome,
});

export const createTemporaryLifetimeTestConfig = () =>
	GameConfigSchema.parse({
		...constantConditions,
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
				maxQueueSize: 1,
				lines: [],

				...baseItem({
					id: "blocker",
				}),
			},
			result: {
				maxQueueSize: 1,
				lines: [],

				...baseItem({
					id: "result",
				}),
			},
			temporaryPlain: {
				...baseItem({
					id: "temporaryPlain",
				}),

				lines: [],
				maxQueueSize: 1,
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 600,
				},
			},
			temporaryOutput: {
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
				maxQueueSize: 1,
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 600,
				},
			},
			producer: {
				...baseItem({
					id: "producer",
				}),

				maxQueueSize: 1,
				lines: [
					{
						...constantLineConditions,
						uid: "line:producer:temporary",
						title: "Temporary",
						description: "Produces one temporary item.",
						runtimeMs: 200,
						input: [],
						outcome: guaranteedOutput({
							itemId: "temporaryPlain",
						}),
					},
				],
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
