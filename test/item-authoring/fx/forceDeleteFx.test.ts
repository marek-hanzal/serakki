import { constantConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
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
	it("clears every consumer binding when its referenced definition is force-deleted, retaining the owner", () => {
		const clock = {
			...createProducerItem({
				id: "clock",
				lines: [
					createExpiryLine(waterOutput, "expiry:clock"),
					createLine({
						uid: "safe:clock",
					}),
				],
			}),
			lifetime: {
				durationMs: 1000,
				lines: [
					{
						lineUid: "expiry:clock",
						weight: 1,
					},
				],
			},
			reactions: [
				{
					uid: "reaction:clock",
					title: "Clock strike",
					conditionUid: "condition:always",
					lines: [
						{
							lineUid: "expiry:clock",
							weight: 1,
						},
					],
				},
				{
					uid: "reaction:retained",
					title: "Still useful",
					conditionUid: "condition:always",
					lines: [
						{
							lineUid: "expiry:clock",
							weight: 5,
						},
						{
							lineUid: "safe:clock",
							weight: 2,
						},
					],
				},
			],
			interval: {
				intervalMs: 1000,
				lines: [
					{
						lineUid: "expiry:clock",
						weight: 1,
					},
				],
			},
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "production:clock",
						lineUid: "expiry:clock",
						runtimeMs: 1000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		};
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			items: {
				...studioTestConfig.items,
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
			reactions: [
				{
					uid: "reaction:retained",
					lines: [
						{
							lineUid: "safe:clock",
							weight: 2,
						},
					],
				},
			],
			lifetime: {
				durationMs: 1000,
				lines: [],
			},
			production: {
				maxQueueSize: 1,
				lines: [],
			},
			interval: {
				intervalMs: 1000,
				lines: [],
			},
			lines: [
				{
					uid: "safe:clock",
				},
			],
		});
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
			...studioTestConfig,
			start: {
				...studioTestConfig.start,
			},
			items: {
				water: studioTestConfig.items.water,
				oil: {
					...constantConditions,
					...oil,
					merge: [
						{
							uid: "merge:78a679b599fa757fcb45726c",
							on: "dragged" as const,
							first: "target",
							target: {
								type: "item",
								itemUid: "water",
							},
							dragged: [
								{
									lineUid: "merge-line:78a679b599fa757fcb45726c:dragged",
									weight: 1,
								},
							],
						},
					],
					lines: [
						{
							uid: "merge-line:78a679b599fa757fcb45726c:dragged",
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
													type: "item",
													subject: "self",
													placement: "drop",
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

		expect(result.config.itemById.get("water")).toBeUndefined();
		expect(result.config.spaces![0]!.board).toEqual([]);
		expect(result.config.itemById.get("oil")?.title).toBe(oil.title);
		expect(result.config.itemById.get("oil")?.merge).toBeUndefined();
		expect(result.config.itemById.get("producer")).toMatchObject({
			lines: [
				{
					uid: "oil-line",
				},
			],
		});
		expect(result.impact).toEqual({
			removedSpaceEntries: [
				{
					spaceUid: "initial",
					title: "Initial",
					count: 1,
				},
			],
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
