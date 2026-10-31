import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const baseItem = (id: string) => ({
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

export const createTemporaryMaterialLifecycleTestConfig = (runtimeMs = 1_000) =>
	GameConfigSchema.parse({
		...constantConditions,
		materials: [
			"owner",
			"temporary",
			"residue",
			"product",
			"blocker",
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
			id: "game:temporary-material-lifecycle",
			title: "Temporary material lifecycle",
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
			owner: {
				...baseItem("owner"),

				maxQueueSize: 2,
				lines: [
					{
						...constantLineConditions,
						uid: "line:owner",
						title: "Temporary material",
						description: "Consumes one or two temporary materials.",
						runtimeMs,
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "temporary",
									},
								},
								quantity: {
									min: 1,
									max: 2,
								},
								mode: "consume",
							},
						],
						outcome: guaranteedOutput("product"),
					},
				],
			},
			temporary: {
				...baseItem("temporary"),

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
						outcome: guaranteedOutput("residue"),
					},
				],
				maxQueueSize: 1,
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 600,
				},
			},
			residue: {
				maxQueueSize: 1,
				lines: [],

				...baseItem("residue"),
			},
			product: {
				maxQueueSize: 1,
				lines: [],

				...baseItem("product"),
			},
			blocker: {
				maxQueueSize: 1,
				lines: [],

				...baseItem("blocker"),
			},
		},
		spaces: [
			{
				uid: "initial",
				title: "initial",
				width: 3,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "home",
				title: "home",
				width: 3,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	});
