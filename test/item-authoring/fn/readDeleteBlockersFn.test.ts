import { constantConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";

import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

describe("readDeleteBlockersFn", () => {
	it("ignores references owned by the deleted item but keeps incoming item references", () => {
		const interaction = {
			rule: {
				uid: "interaction:dc60d1824c68f8f5f153ea1c",
				on: "apply" as const,
				selector: {
					type: "item" as const,
					itemUid: "water",
				},
				dragged: [
					{
						lineUid: "interaction-line:dc60d1824c68f8f5f153ea1c:dragged",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "interaction-line:dc60d1824c68f8f5f153ea1c:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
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
				},
			],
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
				water: {
					...constantConditions,
					...studioTestConfig.items.water,
					lines: interaction.lines,
					interactions: [
						interaction.rule,
					],
				},
				oil: {
					...constantConditions,
					...studioTestConfig.items.water,
					uid: "oil",
					title: "Oil",
					lines: interaction.lines,
					interactions: [
						interaction.rule,
					],
				},
			},
		});

		expect(
			readDeleteBlockersFn({
				config: prepareGameConfigFn(config),
				itemUid: "water",
			}),
		).toEqual([
			expect.objectContaining({
				path: [
					"items",
					"oil",
					"interactions",
					0,
					"selector",
					"itemUid",
				],
			}),
		]);
	});
});
