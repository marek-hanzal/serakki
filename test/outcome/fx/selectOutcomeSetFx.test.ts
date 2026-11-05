import { constantConditions } from "~test/condition/support/constantConditions";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import type { OutcomeSetSchema } from "~/outcome/schema/OutcomeSetSchema";
import { selectOutcomeSetFx } from "~/outcome/fx/selectOutcomeSetFx";

const origin = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
};
const config = GameConfigSchema.parse({
	materials: [],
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
		id: "game:set-test",
		title: "Set test",
		board: {
			width: 1,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 1,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const createSet = (itemId: string, weight = 1): OutcomeSetSchema.Type => {
	return {
		type: "roll",
		weight,
		...constantOutcomeConditions,
		roll: [
			{
				chance: 1,
				outcome: [
					{
						subject: "item" as const,
						type: "item",
						itemUid: itemId,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
						...constantOutcomeConditions,
					},
				],
			},
		],
	};
};

describe("selectOutcomeSetFx", () => {
	it("selects a candidate from the middle cumulative weight range", () => {
		const first = createSet("item:first", 1);
		const middle = createSet("item:middle", 2);
		const last = createSet("item:last", 1);
		const result = Effect.runSync(
			selectOutcomeSetFx({
				definitions: {
					uid: "source",
					...constantConditions,
				},
				origin,
				set: [
					first,
					middle,
					last,
				],
			}).pipe(
				useGameFx({
					config,
				}),
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.7,
					]),
				),
			),
		);

		expect(result).toBe(middle);
	});
});
