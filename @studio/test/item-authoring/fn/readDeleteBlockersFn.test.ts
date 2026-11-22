import {
	StudioTestUids as U,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";

import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

describe("readDeleteBlockersFn", () => {
	it("ignores references owned by the deleted item but keeps incoming item references", () => {
		const interaction = {
			rule: {
				uid: 6001,
				on: "apply" as const,
				selector: {
					type: "item" as const,
					itemUid: U.water,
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
		};
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			spaces: [
				{
					...studioTestConfig.spaces![0]!,
					board: [],
				},
			],
			items: {
				[U.water]: {
					...studioTestConfig.items[U.water],
					interactions: [
						interaction.rule,
					],
				},
				[102]: {
					...studioTestConfig.items[U.water],
					uid: 102,
					title: "Oil",
					conditions: [],
					interactions: [
						{
							...interaction.rule,
							uid: 6002,
						},
					],
				},
			},
		});

		expect(
			readDeleteBlockersFn({
				config: prepareGameConfigFn(config),
				itemUid: U.water,
			}),
		).toEqual([
			expect.objectContaining({
				path: [
					"items",
					"102",
					"interactions",
					0,
					"selector",
					"itemUid",
				],
			}),
		]);
	});
	it("refuses to force-delete an Item that a Move outcome targets", () => {
		const config = GameConfigSchema.parse({
			...studioTestConfig,
			items: {
				...studioTestConfig.items,
				[102]: {
					...studioTestConfig.items[U.water],
					uid: 102,
					title: "Mover",
					production: {
						lines: [
							{
								uid: 7111,
								title: "Move to Water",
								runtimeMs: 0,
								ui: "default",
								input: [],
								outcome: {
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
															type: "move",
															target: {
																type: "item",
																itemUid: U.water,
															},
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
				},
			},
		});

		expect(
			readDeleteBlockersFn({
				config: prepareGameConfigFn(config),
				itemUid: U.water,
			}),
		).toContainEqual(
			expect.objectContaining({
				path: expect.arrayContaining([
					"target",
					"itemUid",
				]),
				forceDeletable: false,
			}),
		);
	});
});
