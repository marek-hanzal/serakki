import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const baseItem = (id: string) => ({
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

export const createTemporaryMaterialLifecycleTestConfig = (runtimeMs = 1_000, quantity = 1) =>
	GameConfigSchema.parse({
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
				...timeConditions,
				...baseItem("owner"),
				lines: [],
				production: {
					maxQueueSize: 2,
					lines: [
						{
							uid: "line:owner",
							line: {
								uid: "line:owner",
								title: "Temporary material",
								description: "Consumes the required temporary materials.",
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
										quantity: quantity,
										mode: "consume",
									},
								],
								outcome: guaranteedOutput("product"),
							},
							runtimeMs: runtimeMs,
							default: false,
							ui: "default",
						},
					],
				},
			},
			temporary: {
				...timeConditions,
				...baseItem("temporary"),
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
									sets: guaranteedOutput("residue").sets.map((set) => ({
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
			residue: {
				...timeConditions,
				...baseItem("residue"),
				lines: [],
			},
			product: {
				...timeConditions,
				...baseItem("product"),
				lines: [],
			},
			blocker: {
				...timeConditions,
				...baseItem("blocker"),
				lines: [],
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
