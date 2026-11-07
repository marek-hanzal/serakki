import { timeConditions } from "~test/condition/support/timeConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";
import { assertConditionReferencesFx } from "~/project-authoring/fx/assertConditionReferencesFx";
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
			interactions: [
				{
					uid: "interaction:clock",
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: [
						{
							...createExpiryLine(waterOutput, "expiry:clock:dragged"),
							weight: 1,
						},
					],
					receiver: [
						{
							...createExpiryLine(waterOutput, "expiry:clock:receiver"),
							weight: 5,
						},
						{
							...createLine({
								uid: "safe:clock:embedded:1",
							}),
							weight: 2,
						},
					],
				},
				{
					uid: "interaction:retained",
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: [
						{
							...createLine({
								uid: "safe:clock:embedded:2",
							}),
							weight: 3,
						},
					],
				},
			],
			lifetime: {
				durationMs: 1000,
				lines: [
					{
						...createExpiryLine(waterOutput, "expiry:clock:lifetime"),
						weight: 1,
					},
				],
			},
			reactions: [
				{
					uid: "reaction:clock",
					title: "Clock strike",
					conditionUid: "condition:daytime",
					lines: [
						{
							...createExpiryLine(waterOutput, "expiry:clock:reaction"),
							weight: 1,
						},
					],
				},
				{
					uid: "reaction:retained",
					title: "Still useful",
					conditionUid: "condition:daytime",
					lines: [
						{
							...createExpiryLine(waterOutput, "expiry:clock:retained"),
							weight: 5,
						},
						{
							...createLine({
								uid: "safe:clock",
							}),
							weight: 2,
						},
					],
				},
			],
			interval: {
				intervalMs: 1000,
				lines: [
					{
						...createExpiryLine(waterOutput, "expiry:clock:interval:2"),
						weight: 1,
					},
				],
			},
			production: {
				maxQueueSize: 1,
				defaultLineUid: "production:clock",
				lines: [
					{
						...createExpiryLine(waterOutput, "production:clock:recipe"),
						uid: "production:clock",
						runtimeMs: {
							base: 1000,
						},
						ui: "default",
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
			}).pipe(Effect.tap(({ config }) => assertConditionReferencesFx(config, "delete-item"))),
		);
		expect(result.config.itemById.get("clock")).toMatchObject({
			interactions: [
				{
					uid: "interaction:clock",
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: undefined,
					receiver: [
						{
							...createLine({
								uid: "safe:clock:embedded:1",
							}),
							weight: 2,
						},
					],
				},
				{
					uid: "interaction:retained",
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: [
						{
							...createLine({
								uid: "safe:clock:embedded:2",
							}),
							weight: 3,
						},
					],
				},
			],
			reactions: [
				{
					uid: "reaction:retained",
					lines: [
						{
							...createLine({
								uid: "safe:clock",
							}),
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
		});
		expect(result.config.itemById.get("clock")?.production?.defaultLineUid).toBeUndefined();
		expect(result.impact.removedLines).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					ownerItemUid: "clock",
					lineUid: "expiry:clock:reaction",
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
					...timeConditions,
					...oil,
					interactions: [
						{
							uid: "interaction:78a679b599fa757fcb45726c",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "water",
							},
							dragged: [
								{
									uid: "interaction-line:78a679b599fa757fcb45726c:dragged",
									title: "dragged Apply/Receive",
									input: [],
									outcome: {
										type: "roll-set",
										sets: [
											{
												type: "roll",
												weight: 1,
												roll: [
													{
														chance: 1,
														outcome: [
															{
																type: "item",
																subject: "self",
																placement: "drop",
															},
														],
													},
												],
											},
										],
									},
									weight: 1,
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
				partner: {
					...createSimpleItem("partner"),
					...timeConditions,
					interval: {
						intervalMs: 1000,
						...waterOutput,
					},
					reactions: [
						{
							uid: "replace-with-water",
							title: "Replace with water",
							conditionUid: "condition:daytime",
							type: "sequence",
							outcome: [
								{
									type: "replace",
									itemUid: "water",
								},
							],
						},
					],
					interactions: [
						{
							uid: "mixed",
							on: "apply",
							selector: {
								type: "item",
								itemUid: "oil",
							},
							dragged: {
								type: "sequence",
								outcome: [
									{
										type: "replace",
										itemUid: "water",
									},
								],
							},
							receiver: [
								{
									uid: "keep",
									title: "Keep",
									weight: 1,
									input: [],
								},
							],
						},
					],
				},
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
		expect(result.config.itemById.get("oil")?.interactions).toBeUndefined();
		expect(result.config.itemById.get("partner")?.interactions?.[0]).toMatchObject({
			uid: "mixed",
			receiver: [
				{
					uid: "keep",
				},
			],
		});
		expect(result.config.itemById.get("partner")?.interactions?.[0].dragged).toBeUndefined();
		expect(result.config.itemById.get("partner")?.reactions).toEqual([]);
		expect(result.config.itemById.get("partner")?.interval).toEqual({
			intervalMs: 1000,
			lines: [],
		});
		expect(result.config.itemById.get("producer")).toMatchObject({
			production: {
				lines: [
					{},
				],
			},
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
			removedInteractionRules: [
				{
					ownerItemUid: "oil",
					ruleNumber: 1,
				},
			],
			removedInteractionBranches: [
				{
					ownerItemUid: "partner",
					ruleNumber: 1,
					branch: "dragged",
				},
			],
			removedReactions: [
				{
					ownerItemUid: "partner",
					reactionUid: "replace-with-water",
					title: "Replace with water",
				},
			],
			clearedIntervalOutputs: [
				"partner",
			],
		});
	});
});
