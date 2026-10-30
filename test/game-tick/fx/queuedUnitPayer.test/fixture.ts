import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import { base, targetUnitInput } from "~test/production-action/fx/itemUnits.test/fixture";

const line = (id: string, input: InputSchema.Type[]) => ({
	uid: id,
	title: id,
	description: id,
	runtimeMs: 5_000,
	input,
	rules: [],
});
export const createConfig = (amount = 1, inputCount = 1) =>
	GameConfigSchema.parse({
		materials: [
			"payer",
			"consumer",
			"independent",
			"absent",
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
			id: "queued-unit",
			title: "Queued unit",
			board: {
				width: 5,
				height: 2,
			},
		},
		templates: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "start",
				title: "Start",
				width: 5,
				height: 2,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpace: 0,
			spaces: [
				{
					space: 0,
					templateUid: "start",
				},
			],
		},
		items: {
			payer: {
				...base({
					id: "payer",
				}),

				units: {
					amount,
				},
				maxQueueSize: 2,
				lines: [
					line("wait", [
						{
							type: "materials",
							mode: "consume",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: "absent",
								},
							},
							quantity: {
								min: 1,
								max: 1,
							},
						},
					]),
					line("free", []),
					line("self", [
						{
							...targetUnitInput("payer"),
							query: {
								...targetUnitInput("payer").query,
								distance: "self",
							},
						},
					]),
				],
			},
			consumer: {
				...base({
					id: "consumer",
				}),

				maxQueueSize: 1,
				lines: [
					line(
						"work",
						Array.from(
							{
								length: inputCount,
							},
							() => targetUnitInput("payer"),
						),
					),
				],
			},
			independent: {
				...base({
					id: "independent",
				}),

				maxQueueSize: 1,
				lines: [
					line("independent-free", []),
				],
			},
			absent: {
				maxQueueSize: 1,
				lines: [],

				...base({
					id: "absent",
				}),
			},
		},
	});
