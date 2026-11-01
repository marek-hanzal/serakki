import { constantConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";

import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

describe("readDeleteBlockersFn", () => {
	it("ignores references owned by the deleted item but keeps incoming item references", () => {
		const merge = {
			rule: {
				uid: "merge:dc60d1824c68f8f5f153ea1c",
				on: "dragged" as const,
				first: "target",
				target: {
					type: "item" as const,
					itemUid: "water",
				},
				dragged: [
					{
						lineUid: "merge-line:dc60d1824c68f8f5f153ea1c:dragged",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "merge-line:dc60d1824c68f8f5f153ea1c:dragged",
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
					lines: merge.lines,
					merge: [
						merge.rule,
					],
				},
				oil: {
					...constantConditions,
					...studioTestConfig.items.water,
					uid: "oil",
					title: "Oil",
					lines: merge.lines,
					merge: [
						merge.rule,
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
					"merge",
					0,
					"target",
					"itemUid",
				],
			}),
		]);
	});
});
