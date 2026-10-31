import { constantConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";

import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

describe("readDeleteBlockersFn", () => {
	it("ignores references owned by the deleted item but keeps incoming item references", () => {
		const merge = {
			action: "use" as const,
			effect: "keep" as const,
			target: {
				type: "item" as const,
				itemUid: "water",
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
				water: {
					...constantConditions,
					...studioTestConfig.items.water,
					merge: [
						merge,
					],
				},
				oil: {
					...constantConditions,
					...studioTestConfig.items.water,
					uid: "oil",
					title: "Oil",
					merge: [
						merge,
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
