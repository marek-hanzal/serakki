// long-file: 388 lines; one force-delete owner: each scenario pins one cleanup or refusal family, and the bulk is literal Item fixtures.
const U = {
	oil: 102,
	producer: 103,
	partner: 104,
	clock: 105,
	clockExpiry: 6101,
	clockSafe: 6102,
	clockInterval: 6103,
	clockLifetime: 6104,
	clockRecipe: 6105,
	clockProduction: 6106,
	waterLine: 6107,
	oilLine: 6108,
	interval: 6201,
	phase: 6202,
	clockInteraction: 6301,
	retainedInteraction: 6302,
	oilInteraction: 6303,
	mixed: 6304,
	waterNearby: 6401,
} as const;
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import {
	StudioTestUids as S,
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { forceDeleteFx } from "~studio/item-authoring/fx/forceDeleteFx";
import { admitProjectConfigFx } from "~studio/project-authoring/fx/admitProjectConfigFx";

import {
	createLine,
	createExpiryLine,
	createOutput,
	createProducerItem,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const waterOutput = createOutput([
	{
		itemUid: S.water,
	},
]);

describe("forceDeleteFx", () => {
	it("clears every consumer binding when its referenced definition is force-deleted, retaining the owner", () => {
		const clock = {
			...createProducerItem({
				uid: U.clock,
				lines: [
					createExpiryLine(waterOutput, U.clockExpiry),
					createLine({
						uid: U.clockSafe,
					}),
				],
			}),
			interactions: [
				{
					uid: U.clockInteraction,
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: InteractionBranchSchema.parse(waterOutput),
					receiver: InteractionBranchSchema.parse(waterOutput),
				},
				{
					uid: U.retainedInteraction,
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "time",
								timeOfDayMs: 43_200_000,
							},
						],
					},
				},
			],
			interval: [
				{
					uid: U.interval,
					intervalMs: 1000,
					...(createExpiryLine(waterOutput, U.clockInterval).outcome ?? {
						type: "sequence",
						outcome: [],
					}),
				},
				{
					uid: U.phase,
					intervalMs: 1000,
					...(createExpiryLine(waterOutput, U.clockLifetime).outcome ?? {
						type: "sequence",
						outcome: [],
					}),
				},
			],
			production: {
				lines: [
					{
						...createExpiryLine(waterOutput, U.clockRecipe),
						uid: U.clockProduction,
						runtimeMs: 1000,
						ui: "default",
					},
				],
			},
		};
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			items: {
				...studioTestConfig.items,
				[U.clock]: clock,
			},
		});
		const previous = {
			config: prepareGameConfigFn(config),
			resources: studioTestResources,
		};
		const result = Effect.runSync(
			forceDeleteFx({
				config: previous.config,
				itemUid: S.water,
			}).pipe(
				Effect.tap(({ config }) =>
					admitProjectConfigFx({
						config,
						previous,
						operation: "delete-item",
					}),
				),
			),
		);
		expect(result.config.itemById.get(U.clock)).toMatchObject({
			interactions: [
				{
					uid: U.clockInteraction,
					on: "receive",
					selector: {
						type: "any",
					},
				},
				{
					uid: U.retainedInteraction,
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "time",
								timeOfDayMs: 43_200_000,
							},
						],
					},
				},
			],
			interval: undefined,
			production: {
				lines: [],
			},
		});
	});

	it("removes every directly referencing structure and keeps unrelated authoring intact", () => {
		const oil = createSimpleItem({
			uid: U.oil,
			title: "oil",
		});
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			start: {
				...studioTestConfig.start,
			},
			items: {
				[S.water]: studioTestConfig.items[S.water],
				[U.oil]: {
					...oil,
					interactions: [
						{
							uid: U.oilInteraction,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: S.water,
							},
							dragged: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 100,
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
						},
					],
				},
				[U.producer]: createProducerItem({
					uid: U.producer,
					lines: [
						createLine({
							uid: U.waterLine,
							title: "water-line",
							outcome: waterOutput,
						}),
						createLine({
							uid: U.oilLine,
							outcome: createOutput([
								{
									itemUid: U.oil,
								},
							]),
						}),
					],
				}),
				[U.partner]: {
					...createSimpleItem({
						uid: U.partner,
						title: "partner",
					}),
					interval: [
						{
							uid: U.interval,
							intervalMs: 1000,
							...waterOutput,
						},
					],
					interactions: [
						{
							uid: U.mixed,
							on: "apply",
							selector: {
								type: "item",
								itemUid: U.oil,
							},
							dragged: {
								type: "sequence",
								outcome: [
									{
										type: "replace",
										itemUid: S.water,
									},
								],
							},
							receiver: {
								type: "sequence",
								outcome: [
									{
										type: "time",
										timeOfDayMs: 43_200_000,
									},
								],
							},
						},
					],
				},
			},
		});

		const result = Effect.runSync(
			forceDeleteFx({
				config: prepareGameConfigFn(config),
				itemUid: S.water,
			}),
		);

		expect(result.config.itemById.get(S.water)).toBeUndefined();
		expect(result.config.spaces![0]!.board).toEqual([]);
		expect(result.config.itemById.get(U.oil)?.title).toBe(oil.title);
		expect(result.config.itemById.get(U.oil)?.interactions).toBeUndefined();
		expect(result.config.itemById.get(U.partner)?.interactions?.[0]).toMatchObject({
			uid: U.mixed,
			receiver: {
				type: "sequence",
				outcome: [
					{
						type: "time",
						timeOfDayMs: 43_200_000,
					},
				],
			},
		});
		expect(result.config.itemById.get(U.partner)?.interactions?.[0].dragged).toBeUndefined();
		expect(result.config.itemById.get(U.partner)?.interval).toBeUndefined();
		expect(result.config.itemById.get(U.producer)).toMatchObject({
			production: {
				lines: [
					{},
				],
			},
		});
		expect(result.impact).toEqual({
			removedSpaceEntries: [
				{
					spaceUid: S.initial,
					title: "Initial",
					count: 1,
				},
			],
			removedLines: [
				{
					ownerItemUid: U.producer,
					lineUid: U.waterLine,
					title: "water-line",
				},
			],
			removedInteractionRules: [
				{
					ownerItemUid: U.oil,
					ruleNumber: 1,
				},
			],
			removedInteractionBranches: [
				{
					ownerItemUid: U.partner,
					ruleNumber: 1,
					branch: "dragged",
				},
			],
			clearedIntervalOutputs: [
				U.partner,
			],
		});
	});

	it("refuses to clean an Item referenced by a Condition Rule", async () => {
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			items: {
				...studioTestConfig.items,
				[U.oil]: createSimpleItem({
					uid: U.oil,
					title: "oil",
					conditions: [
						{
							uid: U.waterNearby,
							title: "Water nearby",
							root: {
								type: "range",
								min: 1,
								not: false,
								query: {
									distance: "any",
									selector: {
										type: "item",
										itemUid: S.water,
									},
								},
							},
						},
					],
				}),
			},
		});
		const failure = await Effect.runPromise(
			forceDeleteFx({
				config: prepareGameConfigFn(config),
				itemUid: S.water,
			}).pipe(Effect.flip),
		);
		expect(failure.message).toContain("force delete does not remove Condition Rules");
	});
});
