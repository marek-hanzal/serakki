import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	createLine,
	createExpiryLine,
	createOutput,
	createProducerItem,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const waterOutput = createOutput([
	{
		itemUid: "water",
	},
]);

describe("forceDeleteFx", () => {
	it("clears Lifetime rule references and expiry line, retaining owners after their final line is removed", () => {
		const clock = {
			...createProducerItem({
				id: "clock",
			}),
			lifetime: {
				enable: true,
				durationMs: 1000,
				rules: [
					{
						type: "enable",
						when: [
							{
								type: "exists",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "water",
									},
								},
							},
						],
					},
				],
			},
			interval: {
				intervalMs: 1000,
			},
			lines: [
				createExpiryLine(waterOutput, "expiry:clock"),
			],
		};
		const config = GameConfigSchema.parse({
			...editorTestConfig,
			items: {
				...editorTestConfig.items,
				clock,
			},
		});
		const result = Effect.runSync(
			forceDeleteFx({
				config: prepareGameConfigFn(config),
				itemUid: "water",
			}),
		);
		expect(result.config.itemById.get("clock")).toMatchObject({
			lifetime: expect.objectContaining({
				rules: [],
			}),
			interval: {
				intervalMs: 1000,
			},
			lines: [],
		});
		expect(result.config.itemById.get("clock")?.lines).toEqual([]);
		expect(result.impact.removedLines).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					ownerItemUid: "clock",
					lineUid: "expiry:clock",
				}),
			]),
		);
	});

	it("removes every directly referencing structure and keeps unrelated authoring intact", () => {
		const oil = createSimpleItem("oil");
		const config = GameConfigSchema.parse({
			...editorTestConfig,
			start: {
				...editorTestConfig.start,
			},
			items: {
				water: editorTestConfig.items.water,
				oil: {
					...oil,
					merge: [
						{
							action: "use",
							effect: "keep",
							target: {
								type: "item",
								itemUid: "water",
							},
						},
					],
					units: {
						amount: 1,
					},
				},
				producer: createProducerItem({
					id: "producer",
					lines: [
						createLine({
							uid: "water-line",
							outcome: waterOutput,
						}),
						createLine({
							uid: "oil-line",
							outcome: createOutput([
								{
									itemUid: "oil",
								},
							]),
						}),
					],
				}),
			},
		});

		const result = Effect.runSync(
			forceDeleteFx({
				config: prepareGameConfigFn(config),
				itemUid: "water",
			}),
		);

		expect(GameConfigSchema.parse(serializeGameConfigFn(result.config))).toEqual(
			serializeGameConfigFn(result.config),
		);
		expect(result.config.itemById.get("water")).toBeUndefined();
		expect(result.config.templates![0]!.board).toEqual([]);
		expect(result.config.itemById.get("oil")).toMatchObject({
			units: {
				amount: 1,
			},
		});
		expect(result.config.itemById.get("oil")?.merge).toBeUndefined();
		expect(result.config.itemById.get("producer")).toMatchObject({
			lines: [
				{
					uid: "oil-line",
				},
			],
		});
		expect(result.impact).toEqual({
			removedTemplateEntries: [
				{
					templateUid: "initial",
					title: "Initial",
					count: 1,
				},
			],
			removedLifetimeRules: [],
			removedLines: [
				{
					ownerItemUid: "producer",
					lineUid: "water-line",
					title: "water-line",
				},
			],
			removedMergeRules: [
				{
					ownerItemUid: "oil",
					ruleNumber: 1,
				},
			],
		});
	});
});
