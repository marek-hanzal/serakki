// long-file: 330 lines; one force-delete owner: one cleanup scenario across every removable family, two refusal families and Group preservation; the bulk is literal Item fixtures.
const U = {
	oil: 102,
	producer: 103,
	partner: 104,
	mover: 105,
	waterLine: 6107,
	oilLine: 6108,
	moveLine: 6109,
	interval: 6201,
	oilInteraction: 6303,
	mixed: 6304,
	waterNearby: 6401,
	liquids: 6501,
} as const;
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
		expect(new Set(result.impact)).toEqual(
			new Set([
				"Remove 1 entries · Space Initial",
				"Remove Line “water-line” and its uses from Test Item",
				"Remove interaction rule 1 from oil",
				"Remove Dragged Outcomes from interaction rule 1 on partner",
				"Remove Interval 1 from partner",
			]),
		);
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
		expect(failure.message).toContain('"conditions",0,"root"');
	});

	it("keeps a Group and its selectors when its last member is deleted", async () => {
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			groups: [
				{
					uid: U.liquids,
					title: "Liquids",
				},
			],
			items: {
				...studioTestConfig.items,
				[S.water]: {
					...studioTestConfig.items[S.water],
					groups: [
						U.liquids,
					],
				},
				[U.oil]: {
					...createSimpleItem({
						uid: U.oil,
						title: "oil",
					}),
					interactions: [
						{
							uid: U.oilInteraction,
							on: "apply" as const,
							selector: {
								type: "group",
								groupUid: U.liquids,
							},
						},
					],
				},
			},
		});
		const result = await Effect.runPromise(
			forceDeleteFx({
				config: prepareGameConfigFn(config),
				itemUid: S.water,
			}),
		);
		expect(result.impact).toEqual([
			"Remove 1 entries · Space Initial",
		]);
		expect(result.config.groups).toEqual(config.groups);
		expect(result.config.itemById.get(U.oil)?.interactions?.[0].selector).toEqual({
			type: "group",
			groupUid: U.liquids,
		});
	});

	it("refuses to clean an Item that a Move outcome targets", async () => {
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			items: {
				...studioTestConfig.items,
				[U.mover]: createProducerItem({
					uid: U.mover,
					lines: [
						createLine({
							uid: U.moveLine,
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "move",
										target: {
											type: "item",
											itemUid: S.water,
										},
									},
								],
							},
						}),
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
		expect(failure.message).toContain('"target","itemUid"');
	});
});
