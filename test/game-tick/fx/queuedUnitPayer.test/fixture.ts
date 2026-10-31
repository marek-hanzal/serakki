import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import { base, targetUnitInput } from "~test/production-action/fx/itemUnits.test/fixture";

const line = (id: string, input: InputSchema.Type[]) => ({
	...constantLineConditions,
	uid: id,
	title: id,
	description: id,
	input,
});
export const createConfig = (amount = 1, inputCount = 1) =>
	GameConfigSchema.parse({
		...constantConditions,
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
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "home",
				title: "Start",
				width: 5,
				height: 2,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		items: {
			payer: {
				...base({
					id: "payer",
				}),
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
				production: {
					maxQueueSize: 2,
					lines: [
						{
							uid: "wait",
							lineUid: "wait",
							runtimeMs: 5_000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
						{
							uid: "free",
							lineUid: "free",
							runtimeMs: 5_000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
						{
							uid: "self",
							lineUid: "self",
							runtimeMs: 5_000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				units: {
					amount,
					lines: [],
				},
			},
			consumer: {
				...base({
					id: "consumer",
				}),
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
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "work",
							lineUid: "work",
							runtimeMs: 5_000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			independent: {
				...base({
					id: "independent",
				}),
				lines: [
					line("independent-free", []),
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "independent-free",
							lineUid: "independent-free",
							runtimeMs: 5_000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			absent: {
				...base({
					id: "absent",
				}),
				lines: [],
			},
		},
	});
